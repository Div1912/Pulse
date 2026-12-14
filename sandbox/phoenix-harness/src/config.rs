//! Strict startup configuration. Anything missing or unsafe stops the harness before it binds a port.

use std::net::SocketAddr;
use std::path::PathBuf;

#[derive(Clone, Debug)]
pub struct Config {
    pub bind: SocketAddr,
    pub token: String,
    pub session_ttl_sec: u64,
    pub max_sessions: usize,
    pub db_path: PathBuf,
    pub programs_lock: PathBuf,
    pub guard_so: PathBuf,
    pub eternal_so: PathBuf,
    pub ember_so: PathBuf,
    pub hawkeye_so: PathBuf,
    pub flight_so: PathBuf,
    pub flicker_so: Option<PathBuf>,
}

fn var(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

fn path(name: &str, default: Option<&str>) -> Result<PathBuf, String> {
    let p = var(name)
        .or_else(|| default.map(str::to_string))
        .ok_or_else(|| format!("{name} is not set"))?;
    let p = PathBuf::from(p);
    if !p.is_file() {
        return Err(format!("{name}: no file at {}", p.display()));
    }
    Ok(p)
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        if var("PHOENIX_MAINNET_BPF_PROGRAMS").is_some() {
            return Err(
                "PHOENIX_MAINNET_BPF_PROGRAMS must be unset: the Sandbox never fetches programs at runtime".into(),
            );
        }
        if var("VERSUS_SANDBOX_ENABLED").as_deref() != Some("true") {
            return Err("VERSUS_SANDBOX_ENABLED is not true".into());
        }
        if var("VERSUS_LIVE_ENABLED").as_deref() == Some("true") {
            return Err("VERSUS_LIVE_ENABLED=true is not allowed in the Sandbox process".into());
        }
        let bind: SocketAddr = var("VERSUS_SANDBOX_HARNESS_BIND")
            .unwrap_or_else(|| "127.0.0.1:8788".into())
            .parse()
            .map_err(|e| format!("VERSUS_SANDBOX_HARNESS_BIND: {e}"))?;
        if !bind.ip().is_loopback() {
            return Err("the harness binds to loopback only".into());
        }
        let token = var("VERSUS_SANDBOX_TOKEN").ok_or("VERSUS_SANDBOX_TOKEN is not set")?;
        if token.len() < 24 {
            return Err("VERSUS_SANDBOX_TOKEN must be at least 24 characters".into());
        }
        let num = |name: &str, default: u64, min: u64, max: u64| -> Result<u64, String> {
            let v = var(name)
                .map(|s| s.parse::<u64>().map_err(|e| format!("{name}: {e}")))
                .transpose()?
                .unwrap_or(default);
            if v < min || v > max {
                return Err(format!("{name} must be between {min} and {max}"));
            }
            Ok(v)
        };
        let flicker_so = var("RISE_SDK_LOCALNET_FLICKER_SO")
            .map(PathBuf::from)
            .filter(|p| p.is_file());
        Ok(Self {
            bind,
            token,
            session_ttl_sec: num("VERSUS_SANDBOX_SESSION_TTL_SEC", 1800, 60, 86_400)?,
            max_sessions: num("VERSUS_SANDBOX_MAX_SESSIONS", 4, 1, 32)? as usize,
            db_path: PathBuf::from(var("VERSUS_SANDBOX_DB_PATH").unwrap_or_else(|| "./.sandbox/sessions".into())),
            programs_lock: path("VERSUS_SANDBOX_PROGRAMS_LOCK", None)?,
            guard_so: path("VERSUS_GUARD_SO", None)?,
            eternal_so: path("RISE_SDK_LOCALNET_ETERNAL_SO", None)?,
            ember_so: path("RISE_SDK_LOCALNET_EMBER_SO", None)?,
            hawkeye_so: path("RISE_SDK_LOCALNET_HAWKEYE_SO", None)?,
            flight_so: path("RISE_SDK_LOCALNET_FLIGHT_SO", None)?,
            flicker_so,
        })
    }
}
