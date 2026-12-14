//! One Sandbox session = one isolated LiteSVM with the real Phoenix programs, the Spread Guard and one local actor.
//!
//! Every open and close is one signed v0 transaction: [compute budget, Guard.execute_pair]. The Guard places both
//! Phoenix market orders through CPI. Nothing here can reach a network.

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;

use borsh::BorshSerialize;
use litesvm::types::{FailedTransactionMetadata, TransactionMetadata};
use phoenix_rise::ix::constants::{
    PROD_PHOENIX_GLOBAL_CONFIGURATION, PROD_PHOENIX_LOG_AUTHORITY, PROD_PHOENIX_PROGRAM_ID,
};
use phoenix_rise_litesvm_test::{
    FixtureActor, SdkLocalnetContext, SdkLocalnetProgram, SdkLocalnetProgramPaths, sdk_localnet_seed_bytes,
};
use pulse_spread_guard::GuardError;
use pulse_spread_guard::intent::{INTENT_VERSION, Operation, PairIntent, RATIO_SCALE, discriminator};
use serde::Serialize;
use sha2::{Digest, Sha256};
use solana_compute_budget_interface::ComputeBudgetInstruction;
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_message::{VersionedMessage, v0};
use solana_pubkey::Pubkey;
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

use crate::artifacts::ArtifactReport;

pub const SYMBOLS: [&str; 3] = ["SOL", "ETH", "BTC"];
/// Controlled starting marks (USD). Labelled as fixture prices everywhere they are shown.
pub const START_PRICES: [(&str, f64); 3] = [("SOL", 150.0), ("ETH", 3000.0), ("BTC", 100_000.0)];
pub const PACKET_LIMIT: usize = 1232;
pub const COMPUTE_LIMIT: u32 = 1_400_000;
/// One quote lot is one millionth of a USD on every Phoenix market.
pub const QUOTE_LOTS_PER_USD: f64 = 1_000_000.0;
const QUOTE_TTL_SLOTS: u64 = 150;
/// The local VM's slot only moves when a test warps it, so quotes also expire on wall-clock time.
pub const QUOTE_TTL_MS: u128 = 60_000;
const SUBACCOUNT_A: u8 = 1;
const SUBACCOUNT_B: u8 = 2;
const LEG_COLLATERAL_USD: f64 = 2_000.0;
const ACTOR_DEPOSIT_ATOMS: u64 = 10_000_000_000; // 10,000 fake USDC
/// 5 bps taker fee on every fixture market, so receipts show real fee deductions.
pub const TAKER_FEE_MICRO: u32 = 500;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: &'static str,
    pub message: String,
}

impl ApiError {
    pub fn new(code: &'static str, message: impl Into<String>) -> Self {
        Self {
            code,
            message: message.into(),
        }
    }
}

pub type ApiResult<T> = Result<T, ApiError>;

fn internal(e: impl std::fmt::Display) -> ApiError {
    ApiError::new("internal", e.to_string())
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Scenario {
    /// Normal fixture liquidity.
    Success,
    /// The next open/close pulls all liquidity from leg B's market just before sending: leg B cannot fill.
    LowDepth,
    /// The next open/close uses a spread bound 1% tighter than the executable ratio: the Guard rejects after both legs.
    GuardBound,
}

pub const SCENARIOS: [&str; 4] = ["success", "low_depth", "guard_bound", "move_prices"];

#[derive(Clone, Debug)]
pub struct Market {
    pub symbol: String,
    pub asset_id: u32,
    pub orderbook: Pubkey,
    pub spline: Pubkey,
    pub tick_size: u64,
    pub base_lot_decimals: i8,
    pub taker_fee: f64,
}

impl Market {
    fn lots_per_unit(&self) -> f64 {
        10f64.powi(self.base_lot_decimals as i32)
    }
    /// USD for `quote_lots` paid for `base_lots`, as a per-unit price.
    pub fn avg_price_usd(&self, base_lots: u64, quote_lots: u64) -> f64 {
        if base_lots == 0 {
            return 0.0;
        }
        (quote_lots as f64 / QUOTE_LOTS_PER_USD) / (base_lots as f64 / self.lots_per_unit())
    }
    fn usd_to_ticks(&self, usd: f64) -> f64 {
        usd * QUOTE_LOTS_PER_USD / self.lots_per_unit() / self.tick_size as f64
    }
    pub fn ticks_to_usd(&self, ticks: u64) -> f64 {
        ticks as f64 * self.tick_size as f64 * self.lots_per_unit() / QUOTE_LOTS_PER_USD
    }
    fn units_to_lots(&self, units: f64) -> u64 {
        (units * self.lots_per_unit()).floor().max(0.0) as u64
    }
    pub fn lots_to_units(&self, lots: u64) -> f64 {
        lots as f64 / self.lots_per_unit()
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegQuote {
    pub symbol: String,
    pub side: &'static str,
    pub base_lots: u64,
    pub units: f64,
    pub expected_avg_price_usd: f64,
    pub expected_notional_usd: f64,
    pub limit_price_usd: f64,
    pub limit_ticks: u64,
    pub estimated_fee_usd: f64,
    pub subaccount: u8,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Quote {
    pub quote_id: String,
    pub operation: &'static str,
    pub long_symbol: String,
    pub short_symbol: String,
    pub margin_usd_per_leg: f64,
    pub leverage: f64,
    pub legs: [LegQuote; 2],
    pub expected_ratio: f64,
    pub ratio_bound: f64,
    pub ratio_bound_e9: u64,
    pub ratio_rule: &'static str,
    pub expected_residual_usd: f64,
    pub residual_cap_usd: f64,
    pub residual_cap_quote_lots: u64,
    pub slippage_bps: u32,
    pub expiry_slot: u64,
    pub expires_at_ms: u128,
    pub state_version: u64,
    pub simulated_compute_units: u64,
    pub tx_bytes: usize,
    pub fees_note: &'static str,
    pub price_source: &'static str,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegFillView {
    pub leg: &'static str,
    pub symbol: String,
    pub side: &'static str,
    pub base_lots: u64,
    pub quote_lots: u64,
    pub units: f64,
    pub avg_price_usd: f64,
    pub notional_usd: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegSnapshot {
    pub symbol: String,
    pub subaccount: u8,
    pub trader_account: String,
    pub base_lots: i64,
    pub units: f64,
    pub collateral_usd: f64,
    pub unrealized_pnl_usd: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Receipt {
    pub run_id: String,
    pub kind: &'static str,
    pub session_id: String,
    pub at_ms: u128,
    pub environment: &'static str,
    pub local_only_note: &'static str,
    pub git_sha: String,
    pub fixture_hash: String,
    pub guard_program: String,
    pub guard_sha256: String,
    pub scenario: Scenario,
    pub status: &'static str,
    pub error_code: Option<u32>,
    pub error_name: Option<String>,
    pub error_detail: Option<String>,
    pub nonce: u64,
    pub expiry_slot: u64,
    pub slot: u64,
    pub signature: String,
    pub compute_units: u64,
    pub fee_lamports: u64,
    pub tx_bytes: usize,
    pub intent: IntentView,
    pub fills: Vec<LegFillView>,
    pub executed_ratio: Option<f64>,
    pub executed_residual_usd: Option<f64>,
    pub first_leg_invoked: bool,
    pub second_leg_invoked: bool,
    pub before: Vec<LegSnapshot>,
    pub after: Vec<LegSnapshot>,
    pub positions_unchanged: bool,
    pub collateral_change_usd: f64,
    /// Taker fees actually collected per leg in this transaction, from each orderbook's fee counter. None if unreadable.
    pub taker_fees_usd: Vec<Option<f64>>,
    pub logs: Vec<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IntentView {
    pub version: u8,
    pub operation: &'static str,
    pub long_symbol: String,
    pub short_symbol: String,
    pub lots_a: u64,
    pub lots_b: u64,
    pub limit_ticks_a: u64,
    pub limit_ticks_b: u64,
    pub ratio_bound_e9: u64,
    pub residual_cap_quote_lots: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenPair {
    pub long_symbol: String,
    pub short_symbol: String,
    pub lots_a: u64,
    pub lots_b: u64,
    pub margin_usd_per_leg: f64,
    pub leverage: f64,
    pub entry_ratio: f64,
    pub entry_run_id: String,
}

/// Shared, read-only for the whole process.
pub struct Engine {
    pub paths: SdkLocalnetProgramPaths,
    pub guard_so: PathBuf,
    pub artifacts: ArtifactReport,
    pub fixture_hash: String,
    pub git_sha: String,
}

pub struct Session {
    pub id: String,
    pub owner: String,
    pub created_ms: u128,
    pub last_used_ms: u128,
    pub ctx: SdkLocalnetContext,
    pub wallet: Keypair,
    pub parent: FixtureActor,
    pub legs: [FixtureActor; 2],
    pub prices: BTreeMap<String, f64>,
    pub markets: BTreeMap<String, Market>,
    pub scenario: Scenario,
    pub state_version: u64,
    pub next_nonce: u64,
    pub quote: Option<(Quote, PairIntent)>,
    pub open: Option<OpenPair>,
    pub receipts: Vec<Receipt>,
    pub idempotency: HashMap<String, serde_json::Value>,
    pub prices_controlled: bool,
}

pub fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

pub fn random_id(prefix: &str) -> String {
    let mut seed = [0u8; 16];
    // Opaque ids only; not secrets. Mix time with a fresh keypair's pubkey for uniqueness.
    let k = Keypair::new();
    seed[..8].copy_from_slice(&(now_ms() as u64).to_le_bytes());
    seed[8..].copy_from_slice(&k.pubkey().to_bytes()[..8]);
    format!("{prefix}_{}", hex::encode(Sha256::digest(seed))[..20].to_string())
}

/// Hash of everything that defines the fixture, so two runs can be compared.
pub fn fixture_description() -> serde_json::Value {
    serde_json::json!({
        "builder": "SdkLocalnetContext::builder (generated exchange)",
        "markets": [
            {"symbol": "SOL", "baseLotDecimals": 2, "tickSize": 10, "startUsd": 150.0},
            {"symbol": "ETH", "baseLotDecimals": 3, "tickSize": 10, "startUsd": 3000.0},
            {"symbol": "BTC", "baseLotDecimals": 4, "tickSize": 100, "startUsd": 100000.0}
        ],
        "liquidity": "default spline profile per market",
        "fees": {"takerFeeMicro": TAKER_FEE_MICRO, "makerFeeMicro": 0},
        "actor": {"name": "versus", "depositUsdc": 10000, "children": [1, 2], "childCollateralUsd": LEG_COLLATERAL_USD}
    })
}

impl Engine {
    pub fn new(paths: SdkLocalnetProgramPaths, guard_so: PathBuf, artifacts: ArtifactReport) -> Self {
        let fixture_hash = hex::encode(Sha256::digest(fixture_description().to_string().as_bytes()));
        let git_sha = option_env!("PULSE_GIT_SHA")
            .map(str::to_string)
            .or_else(|| std::env::var("PULSE_GIT_SHA").ok())
            .unwrap_or_else(|| "unknown".into());
        Self {
            artifacts,
            fixture_hash,
            git_sha,
            guard_so,
            paths,
        }
    }

    fn build_context(&self) -> ApiResult<SdkLocalnetContext> {
        use phoenix_rise::ix::admin::MarketConfig;
        use phoenix_rise_litesvm_test::FixturePrice;
        let eth = MarketConfig::builder()
            .symbol("ETH")
            .base_lot_decimals(3)
            .tick_size_in_quote_lots_per_base_lot(10)
            .build()
            .map_err(internal)?;
        let guard = SdkLocalnetProgram::new(Pubkey::new_from_array(pulse_spread_guard::ID), self.guard_so.clone());
        SdkLocalnetContext::builder(self.paths.clone())
            .market_with_price(
                eth,
                FixturePrice {
                    expo: 3,
                    value: 3_000_000,
                },
            )
            .extra_program(guard)
            .build()
            .map_err(|e| ApiError::new("fixture_failed", e.to_string()))
    }

    pub fn new_session(&self, owner: &str, id: Option<String>) -> ApiResult<Session> {
        let mut ctx = self.build_context()?;
        for sym in SYMBOLS {
            ctx.set_market_fees(
                sym,
                phoenix_rise::ix::admin::MarketFees {
                    maker_fee_micro: 0,
                    taker_fee_micro: TAKER_FEE_MICRO,
                },
            )
            .map_err(|e| ApiError::new("fixture_failed", e.to_string()))?;
        }
        let parent = ctx
            .add_actor("versus", ACTOR_DEPOSIT_ATOMS)
            .map_err(|e| ApiError::new("fixture_failed", e.to_string()))?;
        let child_a = ctx
            .open_funded_child(&parent, SUBACCOUNT_A, LEG_COLLATERAL_USD)
            .map_err(|e| ApiError::new("fixture_failed", e.to_string()))?;
        let child_b = ctx
            .open_funded_child(&parent, SUBACCOUNT_B, LEG_COLLATERAL_USD)
            .map_err(|e| ApiError::new("fixture_failed", e.to_string()))?;
        let wallet = Keypair::new_from_array(sdk_localnet_seed_bytes(&ctx.fixture.keypair_base_seed, &parent.seed));
        if wallet.pubkey().to_string() != parent.pubkey {
            return Err(ApiError::new("fixture_failed", "could not derive the local actor key"));
        }
        let metadata = ctx.metadata_unchecked().map_err(internal)?;
        let mut markets = BTreeMap::new();
        for sym in SYMBOLS {
            let m = metadata
                .get_market(sym)
                .ok_or_else(|| ApiError::new("fixture_failed", format!("{sym} market missing")))?;
            markets.insert(
                sym.to_string(),
                Market {
                    asset_id: m.asset_id,
                    base_lot_decimals: m.base_lots_decimals,
                    orderbook: m.market_pubkey.parse().map_err(internal)?,
                    spline: m.spline_pubkey.parse().map_err(internal)?,
                    symbol: sym.to_string(),
                    taker_fee: m.taker_fee,
                    tick_size: m.tick_size,
                },
            );
        }
        let prices = START_PRICES.iter().map(|(s, p)| (s.to_string(), *p)).collect();
        let now = now_ms();
        Ok(Session {
            created_ms: now,
            ctx,
            id: id.unwrap_or_else(|| random_id("vs")),
            idempotency: HashMap::new(),
            last_used_ms: now,
            legs: [child_a, child_b],
            markets,
            next_nonce: 1,
            open: None,
            owner: owner.to_string(),
            parent,
            prices,
            prices_controlled: false,
            quote: None,
            receipts: Vec::new(),
            scenario: Scenario::Success,
            state_version: 1,
            wallet,
        })
    }
}

/// What a sent or simulated transaction produced.
pub struct Outcome {
    pub ok: bool,
    pub logs: Vec<String>,
    pub compute_units: u64,
    pub signature: String,
    pub fee: u64,
    pub tx_bytes: usize,
    pub error_code: Option<u32>,
    pub error_name: Option<String>,
    pub error_detail: Option<String>,
}

fn outcome_ok(meta: &TransactionMetadata, tx_bytes: usize) -> Outcome {
    Outcome {
        compute_units: meta.compute_units_consumed,
        error_code: None,
        error_detail: None,
        error_name: None,
        fee: meta.fee,
        logs: meta.logs.clone(),
        ok: true,
        signature: meta.signature.to_string(),
        tx_bytes,
    }
}

fn outcome_err(failed: &FailedTransactionMetadata, tx_bytes: usize) -> Outcome {
    use solana_instruction::error::InstructionError;
    use solana_transaction_error::TransactionError;
    let (code, name) = match &failed.err {
        TransactionError::InstructionError(_, InstructionError::Custom(c)) => {
            let guard =
                GuardError::from_code(*c).filter(|_| failed.meta.logs.iter().any(|l| l.contains("spread-guard: FAIL")));
            (
                Some(*c),
                guard
                    .map(|g| g.name().to_string())
                    .or_else(|| phoenix_error_name(&failed.meta.logs)),
            )
        }
        other => (None, Some(format!("{other:?}"))),
    };
    Outcome {
        compute_units: failed.meta.compute_units_consumed,
        error_code: code,
        error_detail: Some(format!("{:?}", failed.err)),
        error_name: name,
        fee: failed.meta.fee,
        logs: failed.meta.logs.clone(),
        ok: false,
        signature: failed.meta.signature.to_string(),
        tx_bytes,
    }
}

/// Phoenix logs "ErrorName: message" before failing. Take the last such line that is not ours.
pub fn phoenix_error_name(logs: &[String]) -> Option<String> {
    logs.iter().rev().find_map(|l| {
        let l = l.strip_prefix("Program log: ")?;
        if l.starts_with("spread-guard:") {
            return None;
        }
        let (name, msg) = l.split_once(": ")?;
        let camel = name.len() >= 4
            && name.chars().next().is_some_and(|c| c.is_ascii_uppercase())
            && name.chars().all(|c| c.is_ascii_alphanumeric());
        camel.then(|| format!("{name}: {}", msg.chars().take(140).collect::<String>()))
    })
}

/// Parse "spread-guard: leg A fill ..." lines into (leg, quote_in, base_in, quote_out, base_out).
pub fn parse_fills(logs: &[String]) -> Vec<(char, [u64; 4])> {
    let mut out = Vec::new();
    for l in logs {
        let Some(rest) = l.split("spread-guard: leg ").nth(1) else {
            continue;
        };
        let leg = rest.chars().next().unwrap_or('?');
        let field = |name: &str| -> u64 {
            rest.split_whitespace()
                .find_map(|p| p.strip_prefix(&format!("{name}=")))
                .and_then(|v| v.parse().ok())
                .unwrap_or(0)
        };
        out.push((
            leg,
            [
                field("quote_in"),
                field("base_in"),
                field("quote_out"),
                field("base_out"),
            ],
        ));
    }
    out
}

impl Session {
    pub fn market(&self, sym: &str) -> ApiResult<&Market> {
        self.markets
            .get(sym)
            .ok_or_else(|| ApiError::new("bad_market", format!("{sym} is not a Sandbox market")))
    }

    pub fn slot(&self) -> u64 {
        self.ctx.svm.get_sysvar::<solana_clock::Clock>().slot
    }

    fn arenas(&self) -> ApiResult<(Pubkey, Vec<Pubkey>, Vec<Pubkey>)> {
        let m = self.ctx.metadata_unchecked().map_err(internal)?;
        let k = m.keys();
        let parse = |v: &Vec<String>| {
            v.iter()
                .map(|s| s.parse::<Pubkey>().map_err(internal))
                .collect::<ApiResult<Vec<_>>>()
        };
        Ok((
            k.perp_asset_map.parse().map_err(internal)?,
            parse(&k.global_trader_index)?,
            parse(&k.active_trader_buffer)?,
        ))
    }

    pub fn receipt_pda(&self, nonce: u64) -> Pubkey {
        pulse_spread_guard::state::receipt_pda(
            &Pubkey::new_from_array(pulse_spread_guard::ID),
            &self.wallet.pubkey(),
            nonce,
        )
        .0
    }

    pub fn leg_trader(&self, sub: u8) -> Pubkey {
        pulse_spread_guard::state::trader_pda(&PROD_PHOENIX_PROGRAM_ID, &self.wallet.pubkey(), sub)
    }

    /// The exact instruction the wallet approves. Account order is the Guard's contract.
    pub fn execute_pair_ix(&self, intent: &PairIntent, a: &str, b: &str) -> ApiResult<Instruction> {
        let (pam, gti, atb) = self.arenas()?;
        let (ma, mb) = (self.market(a)?, self.market(b)?);
        let mut accounts = vec![
            AccountMeta::new(self.wallet.pubkey(), true),
            AccountMeta::new(self.receipt_pda(intent.nonce), false),
            AccountMeta::new_readonly(Pubkey::default(), false),
            AccountMeta::new_readonly(PROD_PHOENIX_PROGRAM_ID, false),
            AccountMeta::new_readonly(PROD_PHOENIX_LOG_AUTHORITY, false),
            AccountMeta::new(PROD_PHOENIX_GLOBAL_CONFIGURATION, false),
            AccountMeta::new(pam, false),
            AccountMeta::new(self.leg_trader(intent.subaccount_a), false),
            AccountMeta::new(ma.orderbook, false),
            AccountMeta::new(ma.spline, false),
            AccountMeta::new(self.leg_trader(intent.subaccount_b), false),
            AccountMeta::new(mb.orderbook, false),
            AccountMeta::new(mb.spline, false),
        ];
        accounts.extend(gti.iter().map(|k| AccountMeta::new(*k, false)));
        accounts.extend(atb.iter().map(|k| AccountMeta::new(*k, false)));
        let mut data = discriminator::EXECUTE_PAIR.to_vec();
        intent.serialize(&mut data).map_err(internal)?;
        Ok(Instruction {
            accounts,
            data,
            program_id: Pubkey::new_from_array(pulse_spread_guard::ID),
        })
    }

    pub fn arena_counts(&self) -> ApiResult<(u8, u8)> {
        let (_, gti, atb) = self.arenas()?;
        Ok((gti.len() as u8, atb.len() as u8))
    }

    /// Compile and sign one v0 transaction with the local wallet. `extra` signers are for tamper tests only.
    pub fn sign(&mut self, ixs: &[Instruction], extra: &[&Keypair]) -> ApiResult<(VersionedTransaction, usize)> {
        let wallet = self.wallet.insecure_clone();
        let mut signers: Vec<&Keypair> = vec![&wallet];
        signers.extend_from_slice(extra);
        self.sign_with(&wallet.pubkey(), ixs, &signers)
    }

    /// Sign with an explicit fee payer and signer set (tamper tests use a payer other than the wallet).
    pub fn sign_with(
        &mut self,
        payer: &Pubkey,
        ixs: &[Instruction],
        signers: &[&Keypair],
    ) -> ApiResult<(VersionedTransaction, usize)> {
        self.ctx.svm.expire_blockhash();
        let blockhash = self.ctx.svm.latest_blockhash();
        let msg = v0::Message::try_compile(payer, ixs, &[], blockhash).map_err(internal)?;
        let tx = VersionedTransaction::try_new(VersionedMessage::V0(msg), signers).map_err(internal)?;
        let bytes = bincode::serialize(&tx).map_err(internal)?.len();
        if bytes > PACKET_LIMIT {
            return Err(ApiError::new(
                "tx_too_large",
                format!("{bytes} bytes is over the {PACKET_LIMIT}-byte packet limit"),
            ));
        }
        Ok((tx, bytes))
    }

    pub fn send(&mut self, ixs: &[Instruction]) -> ApiResult<Outcome> {
        let (tx, bytes) = self.sign(ixs, &[])?;
        self.send_signed(tx, bytes)
    }

    pub fn send_signed(&mut self, tx: VersionedTransaction, bytes: usize) -> ApiResult<Outcome> {
        Ok(match self.ctx.svm.send_transaction(tx) {
            Ok(meta) => outcome_ok(&meta, bytes),
            Err(failed) => outcome_err(&failed, bytes),
        })
    }

    pub fn simulate(&mut self, ixs: &[Instruction]) -> ApiResult<Outcome> {
        let (tx, bytes) = self.sign(ixs, &[])?;
        Ok(match self.ctx.svm.simulate_transaction(tx) {
            Ok(info) => outcome_ok(&info.meta, bytes),
            Err(failed) => outcome_err(&failed, bytes),
        })
    }

    pub fn with_budget(ix: Instruction) -> Vec<Instruction> {
        vec![ComputeBudgetInstruction::set_compute_unit_limit(COMPUTE_LIMIT), ix]
    }

    pub fn snapshot(&mut self, a: &str, b: &str) -> ApiResult<Vec<LegSnapshot>> {
        let mut out = Vec::new();
        for (i, sym) in [a, b].iter().enumerate() {
            let leg = self.legs[i].clone();
            let pos = self.ctx.position(&leg, sym).map_err(internal)?;
            let margin = self.ctx.margin(&leg).map_err(internal)?;
            let m = self.market(sym)?;
            out.push(LegSnapshot {
                base_lots: pos.base_lots,
                collateral_usd: margin.collateral_quote_lots as f64 / QUOTE_LOTS_PER_USD,
                subaccount: leg.subaccount_index,
                symbol: sym.to_string(),
                trader_account: leg.trader_account.clone(),
                units: pos.base_lots as f64 / m.lots_per_unit(),
                unrealized_pnl_usd: margin.unrealized_pnl_quote_lots as f64 / QUOTE_LOTS_PER_USD,
            });
        }
        Ok(out)
    }

    /// Each orderbook's lifetime taker-fee counter, in quote lots.
    pub fn fee_counters(&self, a: &str, b: &str) -> [Option<u64>; 2] {
        let read = |sym: &str| {
            let m = self.markets.get(sym)?;
            let acc = self.ctx.svm.get_account(&m.orderbook)?;
            pulse_spread_guard::state::orderbook_taker_fees(&acc.data)
        };
        [read(a), read(b)]
    }

    fn take_nonce(&mut self) -> u64 {
        let n = self.next_nonce;
        self.next_nonce += 1;
        n
    }

    /// Expected fills from a simulation with wide bounds. Returns (A, B) as (base, quote) or the simulation's failure.
    fn expected_fills(
        &mut self,
        intent: &PairIntent,
        a: &str,
        b: &str,
    ) -> ApiResult<Result<((u64, u64), (u64, u64), Outcome), Outcome>> {
        let ix = self.execute_pair_ix(intent, a, b)?;
        let out = self.simulate(&Self::with_budget(ix))?;
        if !out.ok {
            return Ok(Err(out));
        }
        let fills = parse_fills(&out.logs);
        let get = |leg: char, bid: bool| -> Option<(u64, u64)> {
            fills
                .iter()
                .find(|(l, _)| *l == leg)
                .map(|(_, v)| if bid { (v[3], v[0]) } else { (v[1], v[2]) })
        };
        let a_bid = intent.operation == Operation::Open;
        match (get('A', a_bid), get('B', !a_bid)) {
            (Some(fa), Some(fb)) => Ok(Ok((fa, fb, out))),
            _ => Ok(Err(out)),
        }
    }

    /// Build a quote for opening (long `a`, short `b`) or for closing the open pair.
    pub fn preview(
        &mut self,
        operation: Operation,
        long: &str,
        short: &str,
        margin_usd: f64,
        leverage: f64,
        slippage_bps: u32,
    ) -> ApiResult<Quote> {
        if !(10..=300).contains(&slippage_bps) {
            return Err(ApiError::new("bad_slippage", "slippage must be 10 to 300 bps"));
        }
        let (a, b, lots_a, lots_b, margin_usd, leverage) = match operation {
            Operation::Open => {
                if self.open.is_some() {
                    return Err(ApiError::new("pair_open", "close the open pair first"));
                }
                if long == short {
                    return Err(ApiError::new("same_market", "pick two different markets"));
                }
                if !(5.0..=500.0).contains(&margin_usd) || !margin_usd.is_finite() {
                    return Err(ApiError::new(
                        "bad_margin",
                        "margin per leg must be $5 to $500 in the Sandbox",
                    ));
                }
                if !(1.0..=5.0).contains(&leverage) || !leverage.is_finite() {
                    return Err(ApiError::new("bad_leverage", "leverage must be 1x to 5x"));
                }
                let notional = margin_usd * leverage;
                let (ma, mb) = (self.market(long)?.clone(), self.market(short)?.clone());
                let la = ma.units_to_lots(notional / self.prices[long]);
                let lb = mb.units_to_lots(notional / self.prices[short]);
                if la == 0 || lb == 0 {
                    return Err(ApiError::new(
                        "too_small",
                        "size is below one lot on a leg; raise margin or leverage",
                    ));
                }
                (long.to_string(), short.to_string(), la, lb, margin_usd, leverage)
            }
            Operation::Close => {
                let p = self
                    .open
                    .clone()
                    .ok_or_else(|| ApiError::new("no_pair", "there is no open pair"))?;
                (
                    p.long_symbol,
                    p.short_symbol,
                    p.lots_a,
                    p.lots_b,
                    p.margin_usd_per_leg,
                    p.leverage,
                )
            }
        };
        let (ma, mb) = (self.market(&a)?.clone(), self.market(&b)?.clone());
        let (gti_n, atb_n) = self.arena_counts()?;
        let slot = self.slot();
        let a_bid = operation == Operation::Open;
        let wide = |m: &Market, sym: &str, bid: bool, prices: &BTreeMap<String, f64>| -> u64 {
            let px = prices[sym] * if bid { 1.5 } else { 0.5 };
            (m.usd_to_ticks(px).round() as u64).max(1)
        };
        let probe = PairIntent {
            active_trader_buffer_count: atb_n,
            asset_a: ma.asset_id,
            asset_b: mb.asset_id,
            expiry_slot: slot + QUOTE_TTL_SLOTS,
            global_trader_index_count: gti_n,
            limit_ticks_a: wide(&ma, &a, a_bid, &self.prices),
            limit_ticks_b: wide(&mb, &b, !a_bid, &self.prices),
            lots_a,
            lots_b,
            nonce: u64::MAX - self.next_nonce,
            operation,
            ratio_bound_e9: if a_bid { 1_000_000_000_000_000_000 } else { 1 },
            residual_cap_quote_lots: u64::MAX / 4,
            subaccount_a: SUBACCOUNT_A,
            subaccount_b: SUBACCOUNT_B,
            version: INTENT_VERSION,
        };
        let ((qa_base, qa_quote), (qb_base, qb_quote), sim) = match self.expected_fills(&probe, &a, &b)? {
            Ok(v) => v,
            Err(out) => {
                return Err(ApiError::new(
                    "not_executable",
                    format!(
                        "the pair cannot fill on the fixture books right now: {}",
                        out.error_name.unwrap_or_else(|| out.error_detail.unwrap_or_default())
                    ),
                ));
            }
        };
        let slip = slippage_bps as f64 / 10_000.0;
        let ea = ma.avg_price_usd(qa_base, qa_quote);
        let eb = mb.avg_price_usd(qb_base, qb_quote);
        let limit = |m: &Market, px: f64, bid: bool| -> u64 {
            let t = m.usd_to_ticks(px * if bid { 1.0 + slip } else { 1.0 - slip });
            (if bid { t.ceil() } else { t.floor() }).max(1.0) as u64
        };
        let limit_a = limit(&ma, ea, a_bid);
        let limit_b = limit(&mb, eb, !a_bid);
        let expected_ratio = ea / eb;
        let bound = if a_bid {
            expected_ratio * (1.0 + slip)
        } else {
            expected_ratio * (1.0 - slip)
        };
        let bound_e9 = (bound * RATIO_SCALE as f64).round().max(1.0) as u64;
        let notional_a = qa_quote as f64 / QUOTE_LOTS_PER_USD;
        let notional_b = qb_quote as f64 / QUOTE_LOTS_PER_USD;
        // Residual cap (open): 1% of target gross notional plus one lot of rounding on each leg.
        let target = margin_usd * leverage;
        let lot_a_usd = ea / ma.lots_per_unit();
        let lot_b_usd = eb / mb.lots_per_unit();
        let cap_usd = 0.01 * 2.0 * target + lot_a_usd + lot_b_usd;
        let cap_lots = if a_bid {
            (cap_usd * QUOTE_LOTS_PER_USD).ceil() as u64
        } else {
            0
        };
        let quote = Quote {
            expected_ratio,
            expected_residual_usd: (notional_a - notional_b).abs(),
            expiry_slot: slot + QUOTE_TTL_SLOTS,
            expires_at_ms: now_ms() + QUOTE_TTL_MS,
            fees_note: "Fees are charged by Phoenix from collateral and shown in the receipt as a collateral change; the Guard does not cap fees.",
            leverage,
            legs: [
                LegQuote {
                    estimated_fee_usd: notional_a * ma.taker_fee,
                    expected_avg_price_usd: ea,
                    expected_notional_usd: notional_a,
                    limit_price_usd: ma.ticks_to_usd(limit_a),
                    limit_ticks: limit_a,
                    base_lots: lots_a,
                    side: if a_bid { "buy" } else { "sell" },
                    subaccount: SUBACCOUNT_A,
                    symbol: a.clone(),
                    units: ma.lots_to_units(lots_a),
                },
                LegQuote {
                    estimated_fee_usd: notional_b * mb.taker_fee,
                    expected_avg_price_usd: eb,
                    expected_notional_usd: notional_b,
                    limit_price_usd: mb.ticks_to_usd(limit_b),
                    limit_ticks: limit_b,
                    base_lots: lots_b,
                    side: if a_bid { "sell" } else { "buy" },
                    subaccount: SUBACCOUNT_B,
                    symbol: b.clone(),
                    units: mb.lots_to_units(lots_b),
                },
            ],
            long_symbol: a.clone(),
            margin_usd_per_leg: margin_usd,
            operation: if a_bid { "open" } else { "close" },
            price_source: "Local fixture books (controlled test liquidity), not market prices",
            quote_id: random_id("q"),
            ratio_bound: bound,
            ratio_bound_e9: bound_e9,
            ratio_rule: if a_bid {
                "executed long/short price ratio must be at or below the bound"
            } else {
                "executed long/short price ratio must be at or above the bound"
            },
            residual_cap_quote_lots: cap_lots,
            residual_cap_usd: if a_bid { cap_usd } else { 0.0 },
            short_symbol: b.clone(),
            simulated_compute_units: sim.compute_units,
            slippage_bps,
            state_version: self.state_version,
            tx_bytes: sim.tx_bytes,
        };
        let intent = PairIntent {
            limit_ticks_a: limit_a,
            limit_ticks_b: limit_b,
            ratio_bound_e9: bound_e9,
            residual_cap_quote_lots: cap_lots,
            ..probe
        };
        self.quote = Some((quote.clone(), intent));
        Ok(quote)
    }

    /// Execute the approved quote as one signed local transaction.
    pub fn execute(&mut self, quote_id: &str, engine: &Engine) -> ApiResult<Receipt> {
        let (quote, mut intent) = self
            .quote
            .clone()
            .ok_or_else(|| ApiError::new("no_quote", "preview first"))?;
        if quote.quote_id != quote_id {
            return Err(ApiError::new(
                "quote_mismatch",
                "that quote is not the latest one; preview again",
            ));
        }
        if quote.state_version != self.state_version {
            return Err(ApiError::new(
                "quote_stale",
                "the Sandbox changed after this preview; preview again",
            ));
        }
        if self.slot() > quote.expiry_slot || now_ms() > quote.expires_at_ms {
            return Err(ApiError::new("quote_expired", "the quote expired; preview again"));
        }
        let is_open = quote.operation == "open";
        if is_open && self.open.is_some() {
            return Err(ApiError::new("pair_open", "close the open pair first"));
        }
        if !is_open && self.open.is_none() {
            return Err(ApiError::new("no_pair", "there is no open pair"));
        }
        let (a, b) = (quote.long_symbol.clone(), quote.short_symbol.clone());
        intent.nonce = self.take_nonce();
        let scenario = self.scenario;
        if scenario == Scenario::GuardBound {
            // 1% tighter than the executable ratio: both legs fill, then the Guard must reject.
            let tight = if is_open {
                quote.expected_ratio * 0.99
            } else {
                quote.expected_ratio * 1.01
            };
            intent.ratio_bound_e9 = (tight * RATIO_SCALE as f64).round().max(1.0) as u64;
        }
        let before = self.snapshot(&a, &b)?;
        let fees_before = self.fee_counters(&a, &b);
        if scenario == Scenario::LowDepth {
            self.ctx.remove_spline_liquidity(&b).map_err(internal)?;
        }
        let ix = self.execute_pair_ix(&intent, &a, &b)?;
        let out = self.send(&Self::with_budget(ix));
        if scenario == Scenario::LowDepth {
            self.ctx
                .set_spline_liquidity(&b, phoenix_rise_litesvm_test::liquidity::SplineLiquidity::default())
                .map_err(internal)?;
        }
        let out = out?;
        let fees_after = self.fee_counters(&a, &b);
        let fees: Vec<Option<f64>> = fees_before
            .iter()
            .zip(fees_after.iter())
            .map(|(x, y)| Some(y.as_ref()?.checked_sub(*x.as_ref()?)? as f64 / QUOTE_LOTS_PER_USD))
            .collect();
        let after = self.snapshot(&a, &b)?;
        self.state_version += 1;
        self.quote = None;
        let receipt = self.receipt(engine, &quote, &intent, scenario, out, before, after, fees);
        if receipt.status == "pass" {
            if is_open {
                self.open = Some(OpenPair {
                    entry_ratio: receipt.executed_ratio.unwrap_or(0.0),
                    entry_run_id: receipt.run_id.clone(),
                    lots_a: intent.lots_a,
                    lots_b: intent.lots_b,
                    leverage: quote.leverage,
                    long_symbol: a,
                    margin_usd_per_leg: quote.margin_usd_per_leg,
                    short_symbol: b,
                });
            } else {
                self.open = None;
            }
        }
        self.receipts.push(receipt.clone());
        Ok(receipt)
    }

    #[allow(clippy::too_many_arguments)]
    fn receipt(
        &self,
        engine: &Engine,
        quote: &Quote,
        intent: &PairIntent,
        scenario: Scenario,
        out: Outcome,
        before: Vec<LegSnapshot>,
        after: Vec<LegSnapshot>,
        taker_fees_usd: Vec<Option<f64>>,
    ) -> Receipt {
        let is_open = intent.operation == Operation::Open;
        let (a, b) = (&quote.long_symbol, &quote.short_symbol);
        let ma = &self.markets[a];
        let mb = &self.markets[b];
        let fills_raw = parse_fills(&out.logs);
        let mut fills = Vec::new();
        for (leg, v) in &fills_raw {
            let (sym, m, bid) = if *leg == 'A' {
                (a, ma, is_open)
            } else {
                (b, mb, !is_open)
            };
            let (base, quote_lots) = if bid { (v[3], v[0]) } else { (v[1], v[2]) };
            fills.push(LegFillView {
                avg_price_usd: m.avg_price_usd(base, quote_lots),
                base_lots: base,
                leg: if *leg == 'A' { "A" } else { "B" },
                notional_usd: quote_lots as f64 / QUOTE_LOTS_PER_USD,
                quote_lots,
                side: if bid { "buy" } else { "sell" },
                symbol: sym.clone(),
                units: m.lots_to_units(base),
            });
        }
        let ratio = (fills.len() == 2).then(|| fills[0].avg_price_usd / fills[1].avg_price_usd);
        let residual = (fills.len() == 2).then(|| (fills[0].notional_usd - fills[1].notional_usd).abs());
        let positions_unchanged = before.iter().zip(&after).all(|(x, y)| x.base_lots == y.base_lots);
        let collateral_change: f64 =
            after.iter().map(|s| s.collateral_usd).sum::<f64>() - before.iter().map(|s| s.collateral_usd).sum::<f64>();
        let status = if out.ok {
            "pass"
        } else if out
            .error_name
            .as_deref()
            .is_some_and(|n| GuardError::from_name(n).is_some())
        {
            "rejected"
        } else {
            "failed"
        };
        let phoenix_invokes = out
            .logs
            .iter()
            .filter(|l| l.starts_with(&format!("Program {PROD_PHOENIX_PROGRAM_ID} invoke [2]")))
            .count();
        Receipt {
            after,
            at_ms: now_ms(),
            before,
            collateral_change_usd: collateral_change,
            compute_units: out.compute_units,
            environment: "sandbox",
            error_code: out.error_code,
            error_detail: out.error_detail,
            error_name: out.error_name,
            executed_ratio: ratio,
            executed_residual_usd: residual,
            expiry_slot: intent.expiry_slot,
            fee_lamports: out.fee,
            fills,
            first_leg_invoked: phoenix_invokes >= 1,
            fixture_hash: engine.fixture_hash.clone(),
            git_sha: engine.git_sha.clone(),
            guard_program: engine.artifacts.guard.id.clone(),
            guard_sha256: engine.artifacts.guard.sha256.clone(),
            intent: IntentView {
                limit_ticks_a: intent.limit_ticks_a,
                limit_ticks_b: intent.limit_ticks_b,
                long_symbol: a.clone(),
                lots_a: intent.lots_a,
                lots_b: intent.lots_b,
                operation: if is_open { "open" } else { "close" },
                ratio_bound_e9: intent.ratio_bound_e9,
                residual_cap_quote_lots: intent.residual_cap_quote_lots,
                short_symbol: b.clone(),
                version: intent.version,
            },
            kind: if is_open { "open" } else { "close" },
            local_only_note: "Local LiteSVM transaction. Not on any Solana cluster; there is no explorer link.",
            logs: out.logs,
            nonce: intent.nonce,
            positions_unchanged,
            run_id: random_id("run"),
            scenario,
            second_leg_invoked: phoenix_invokes >= 2,
            session_id: self.id.clone(),
            signature: out.signature,
            slot: self.slot(),
            status,
            taker_fees_usd,
            tx_bytes: out.tx_bytes,
        }
    }

    /// Allowlisted scenario switches. `move_prices` is a controlled, labelled fixture price change.
    pub fn set_scenario(&mut self, id: &str) -> ApiResult<()> {
        match id {
            "success" => self.scenario = Scenario::Success,
            "low_depth" => self.scenario = Scenario::LowDepth,
            "guard_bound" => self.scenario = Scenario::GuardBound,
            "move_prices" => {
                let p = self
                    .open
                    .clone()
                    .ok_or_else(|| ApiError::new("no_pair", "open a pair first"))?;
                let up = self.prices[&p.long_symbol] * 1.02;
                let down = self.prices[&p.short_symbol] * 0.99;
                self.ctx.set_mark_price(&p.long_symbol, up).map_err(internal)?;
                self.ctx.set_mark_price(&p.short_symbol, down).map_err(internal)?;
                self.prices.insert(p.long_symbol, up);
                self.prices.insert(p.short_symbol, down);
                self.prices_controlled = true;
            }
            _ => {
                return Err(ApiError::new(
                    "bad_scenario",
                    format!("scenario must be one of {SCENARIOS:?}"),
                ));
            }
        }
        self.state_version += 1;
        self.quote = None;
        Ok(())
    }
}

trait FromName {
    fn from_name(name: &str) -> Option<GuardError>;
}
impl FromName for GuardError {
    fn from_name(name: &str) -> Option<GuardError> {
        pulse_spread_guard::error::ALL
            .iter()
            .copied()
            .find(|e| e.name() == name)
    }
}
