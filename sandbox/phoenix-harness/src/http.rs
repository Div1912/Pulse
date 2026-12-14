//! Loopback-only HTTP API. Every request needs the service token; every session is bound to one owner id.
//! Requests are handled one at a time, so state changes inside a session are serialized.

use std::collections::HashMap;
use std::io::Read;

use pulse_spread_guard::intent::Operation;
use serde::Deserialize;
use serde_json::{Value, json};
use tiny_http::{Header, Method, Request, Response, Server};

use crate::config::Config;
use crate::engine::{ApiError, ApiResult, Engine, SCENARIOS, Session, now_ms};

pub struct SelfTest {
    pub ok: bool,
    pub detail: Value,
}

pub struct App {
    pub config: Config,
    pub engine: Engine,
    pub sessions: HashMap<String, Session>,
    pub self_test: SelfTest,
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn header<'a>(req: &'a Request, name: &'static str) -> Option<&'a str> {
    req.headers()
        .iter()
        .find(|h| h.field.equiv(name))
        .map(|h| h.value.as_str())
}

fn status_for(code: &str) -> u16 {
    match code {
        "unauthorized" => 401,
        "not_found" => 404,
        "too_many_sessions" => 429,
        "internal" | "fixture_failed" => 500,
        "quote_stale" | "quote_expired" | "quote_mismatch" | "pair_open" | "no_pair" | "no_quote" => 409,
        _ => 400,
    }
}

fn reply(req: Request, status: u16, body: Value) {
    let data = serde_json::to_vec(&body).unwrap_or_default();
    let resp = Response::from_data(data)
        .with_status_code(status)
        .with_header(Header::from_bytes(&b"content-type"[..], &b"application/json"[..]).unwrap())
        .with_header(Header::from_bytes(&b"cache-control"[..], &b"no-store"[..]).unwrap());
    let _ = req.respond(resp);
}

fn err_json(e: &ApiError) -> Value {
    json!({ "error": { "code": e.code, "message": e.message } })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PreviewBody {
    operation: String,
    long: Option<String>,
    short: Option<String>,
    margin_usd: Option<f64>,
    leverage: Option<f64>,
    slippage_bps: Option<u32>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ExecuteBody {
    quote_id: String,
    idempotency_key: String,
}

#[derive(Deserialize)]
struct ScenarioBody {
    id: String,
}

fn parse<T: for<'de> Deserialize<'de>>(body: &str) -> ApiResult<T> {
    serde_json::from_str(body).map_err(|e| ApiError::new("bad_request", e.to_string()))
}

fn valid_owner(owner: &str) -> bool {
    (3..=64).contains(&owner.len()) && owner.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
}

impl App {
    fn sweep(&mut self) {
        let ttl = self.config.session_ttl_sec as u128 * 1000;
        let now = now_ms();
        self.sessions.retain(|_, s| now.saturating_sub(s.last_used_ms) < ttl);
    }

    pub fn health(&self) -> Value {
        json!({
            "ok": self.self_test.ok,
            "environment": "sandbox",
            "network": "local LiteSVM (no cluster, no outbound network)",
            "signatureChecks": true,
            "blockhashChecks": true,
            "riseSdkCommit": self.engine.artifacts.rise_sdk_commit,
            "programs": self.engine.artifacts.programs,
            "guard": self.engine.artifacts.guard,
            "fixtureHash": self.engine.fixture_hash,
            "fixtureReady": self.self_test.ok,
            "guardReady": self.self_test.ok,
            "selfTest": self.self_test.detail,
            "gitSha": self.engine.git_sha,
            "sessions": self.sessions.len(),
            "maxSessions": self.config.max_sessions,
        })
    }

    fn session_view(s: &mut Session) -> ApiResult<Value> {
        let live = match s.open.clone() {
            Some(p) => Some(s.snapshot(&p.long_symbol, &p.short_symbol)?),
            None => None,
        };
        Ok(json!({
            "sessionId": s.id,
            "environment": "sandbox",
            "createdAtMs": s.created_ms,
            "prices": s.prices,
            "pricesControlled": s.prices_controlled,
            "priceSource": "Local fixture marks. Controlled by the Sandbox, not market data.",
            "scenario": s.scenario,
            "scenarios": SCENARIOS,
            "stateVersion": s.state_version,
            "openPair": s.open,
            "live": live,
            "receipts": s.receipts.len(),
            "wallet": s.parent.pubkey,
            "walletNote": "Disposable local fixture key. Not your wallet and not Seed Vault.",
        }))
    }

    fn persist(&self, s: &Session, receipt: &Value) {
        let dir = self.config.db_path.join(&s.id);
        if std::fs::create_dir_all(&dir).is_ok() {
            let name = receipt["runId"].as_str().unwrap_or("run");
            let _ = std::fs::write(
                dir.join(format!("{name}.json")),
                serde_json::to_vec_pretty(receipt).unwrap_or_default(),
            );
        }
    }

    fn route(&mut self, method: &Method, path: &str, owner: &str, body: &str) -> ApiResult<(u16, Value)> {
        let parts: Vec<&str> = path.trim_matches('/').split('/').collect();
        match (method, parts.as_slice()) {
            (Method::Get, ["health"]) => Ok((200, self.health())),
            (Method::Post, ["sessions"]) => {
                self.sweep();
                if let Some(s) = self.sessions.values_mut().find(|s| s.owner == owner) {
                    s.last_used_ms = now_ms();
                    return Ok((200, Self::session_view(s)?));
                }
                if self.sessions.len() >= self.config.max_sessions {
                    return Err(ApiError::new(
                        "too_many_sessions",
                        "the Sandbox is at its session limit; try again later",
                    ));
                }
                let mut s = self.engine.new_session(owner, None)?;
                let view = Self::session_view(&mut s)?;
                self.sessions.insert(s.id.clone(), s);
                Ok((201, view))
            }
            (_, ["sessions", id, rest @ ..]) => {
                self.sweep();
                let id = id.to_string();
                let engine = &self.engine;
                let s = self
                    .sessions
                    .get_mut(&id)
                    .filter(|s| s.owner == owner)
                    .ok_or_else(|| ApiError::new("not_found", "no such session"))?;
                s.last_used_ms = now_ms();
                match (method, rest) {
                    (Method::Get, []) => Ok((200, Self::session_view(s)?)),
                    (Method::Post, ["preview"]) => {
                        let b: PreviewBody = parse(body)?;
                        let op = match b.operation.as_str() {
                            "open" => Operation::Open,
                            "close" => Operation::Close,
                            _ => return Err(ApiError::new("bad_request", "operation must be open or close")),
                        };
                        let long = b.long.unwrap_or_default().to_uppercase();
                        let short = b.short.unwrap_or_default().to_uppercase();
                        let q = s.preview(
                            op,
                            &long,
                            &short,
                            b.margin_usd.unwrap_or(0.0),
                            b.leverage.unwrap_or(0.0),
                            b.slippage_bps.unwrap_or(50),
                        )?;
                        Ok((200, json!({ "environment": "sandbox", "quote": q })))
                    }
                    (Method::Post, [kind @ ("open" | "close")]) => {
                        let b: ExecuteBody = parse(body)?;
                        if !(8..=80).contains(&b.idempotency_key.len()) {
                            return Err(ApiError::new(
                                "bad_request",
                                "idempotencyKey must be 8 to 80 characters",
                            ));
                        }
                        let key = format!("{kind}:{}", b.idempotency_key);
                        if let Some(prev) = s.idempotency.get(&key) {
                            return Ok((
                                200,
                                json!({ "environment": "sandbox", "replayed": true, "receipt": prev }),
                            ));
                        }
                        let expected = if *kind == "open" { "open" } else { "close" };
                        if s.quote.as_ref().is_some_and(|(q, _)| q.operation != expected) {
                            return Err(ApiError::new(
                                "quote_mismatch",
                                format!("the latest quote is not a {expected} quote"),
                            ));
                        }
                        let receipt = s.execute(&b.quote_id, engine)?;
                        let value =
                            serde_json::to_value(&receipt).map_err(|e| ApiError::new("internal", e.to_string()))?;
                        s.idempotency.insert(key, value.clone());
                        let sid = s.id.clone();
                        if let Some(sess) = self.sessions.get(&sid) {
                            self.persist(sess, &value);
                        }
                        Ok((
                            200,
                            json!({ "environment": "sandbox", "replayed": false, "receipt": value }),
                        ))
                    }
                    (Method::Post, ["scenario"]) => {
                        let b: ScenarioBody = parse(body)?;
                        s.set_scenario(&b.id)?;
                        Ok((200, Self::session_view(s)?))
                    }
                    (Method::Post, ["reset"]) => {
                        let owner = s.owner.clone();
                        let fresh = self.engine.new_session(&owner, Some(id.clone()))?;
                        self.sessions.insert(id.clone(), fresh);
                        let s = self.sessions.get_mut(&id).expect("just inserted");
                        Ok((200, Self::session_view(s)?))
                    }
                    (Method::Get, ["evidence"]) => Ok((
                        200,
                        json!({
                            "environment": "sandbox",
                            "sessionId": s.id,
                            "fixtureHash": self.engine.fixture_hash,
                            "riseSdkCommit": self.engine.artifacts.rise_sdk_commit,
                            "programs": self.engine.artifacts.programs,
                            "guard": self.engine.artifacts.guard,
                            "receipts": s.receipts,
                        }),
                    )),
                    _ => Err(ApiError::new("not_found", "no such route")),
                }
            }
            _ => Err(ApiError::new("not_found", "no such route")),
        }
    }

    pub fn handle(&mut self, mut req: Request) {
        let authorized = header(&req, "authorization")
            .and_then(|v| v.strip_prefix("Bearer "))
            .is_some_and(|t| constant_time_eq(t.as_bytes(), self.config.token.as_bytes()));
        if !authorized {
            return reply(
                req,
                401,
                err_json(&ApiError::new("unauthorized", "missing or wrong service token")),
            );
        }
        let path = req.url().split('?').next().unwrap_or("").to_string();
        let method = req.method().clone();
        let owner = header(&req, "x-versus-owner").unwrap_or("").to_string();
        if path != "/health" && !valid_owner(&owner) {
            return reply(
                req,
                400,
                err_json(&ApiError::new("bad_owner", "x-versus-owner is missing or invalid")),
            );
        }
        let mut body = String::new();
        if req.as_reader().take(64 * 1024).read_to_string(&mut body).is_err() {
            return reply(
                req,
                400,
                err_json(&ApiError::new("bad_request", "body is not UTF-8 or too large")),
            );
        }
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            self.route(&method, &path, &owner, &body)
        }));
        match result {
            Ok(Ok((status, value))) => reply(req, status, value),
            Ok(Err(e)) => reply(req, status_for(e.code), err_json(&e)),
            Err(_) => reply(
                req,
                500,
                err_json(&ApiError::new("internal", "the Sandbox VM panicked; reset the session")),
            ),
        }
    }

    pub fn serve(mut self) -> Result<(), String> {
        let server = Server::http(self.config.bind).map_err(|e| e.to_string())?;
        eprintln!("versus-sandbox harness listening on http://{}", self.config.bind);
        for req in server.incoming_requests() {
            self.handle(req);
        }
        Ok(())
    }
}
