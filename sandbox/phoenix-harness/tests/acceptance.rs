//! Versus Sandbox acceptance tests (Setup 4, section F). Real Phoenix SBF programs + the real Guard SBF, in LiteSVM
//! with signature and blockhash checks on. Missing artifacts fail the run; nothing is skipped or mocked.
//!
//!   RISE_SDK_LOCALNET_ETERNAL_SO=... (and EMBER/HAWKEYE/FLIGHT) VERSUS_GUARD_SO=... \
//!   VERSUS_SANDBOX_PROGRAMS_LOCK=../phoenix-programs.lock.json cargo test --release -- --test-threads=1

use std::path::PathBuf;

use phoenix_rise::ix::constants::PROD_PHOENIX_PROGRAM_ID;
use phoenix_rise_litesvm_test::SdkLocalnetProgramPaths;
use pulse_phoenix_harness::artifacts::{self, ArtifactReport, ProgramReport};
use pulse_phoenix_harness::engine::{Engine, Outcome, Session};
use pulse_spread_guard::intent::{Operation, PairIntent, discriminator};
use solana_instruction::{AccountMeta, Instruction};
use solana_keypair::Keypair;
use solana_pubkey::Pubkey;
use solana_signer::Signer;

fn env_path(name: &str) -> PathBuf {
    let p = PathBuf::from(std::env::var(name).unwrap_or_else(|_| panic!("{name} must be set (no artifact skips)")));
    assert!(p.is_file(), "{name}: missing {}", p.display());
    p
}

fn engine() -> Engine {
    assert!(
        std::env::var("PHOENIX_MAINNET_BPF_PROGRAMS").is_err(),
        "tests never fetch programs"
    );
    let paths = SdkLocalnetProgramPaths {
        ember: env_path("RISE_SDK_LOCALNET_EMBER_SO"),
        flicker: None,
        flight: Some(env_path("RISE_SDK_LOCALNET_FLIGHT_SO")),
        hawkeye: Some(env_path("RISE_SDK_LOCALNET_HAWKEYE_SO")),
        phoenix_eternal: env_path("RISE_SDK_LOCALNET_ETERNAL_SO"),
    };
    let guard = env_path("VERSUS_GUARD_SO");
    let (sha, bytes) = artifacts::sha256_file(&guard).unwrap();
    let report = ArtifactReport {
        guard: ProgramReport {
            bytes,
            id: artifacts::pulse_spread_guard_id(),
            name: "pulse-spread-guard".into(),
            pinned: false,
            retrieved_at_slot: None,
            sha256: sha,
        },
        programs: vec![],
        rise_sdk_commit: artifacts::RISE_SDK_COMMIT.into(),
    };
    Engine::new(paths, guard, report)
}

fn session(e: &Engine) -> Session {
    e.new_session("tester", None).expect("fixture boots")
}

/// A fresh, executable intent from a real preview.
fn open_intent(s: &mut Session, long: &str, short: &str) -> PairIntent {
    s.preview(Operation::Open, long, short, 50.0, 2.0, 50).expect("preview");
    let mut i = s.quote.clone().unwrap().1;
    i.nonce = 1000 + s.next_nonce;
    s.next_nonce += 1;
    i
}

fn send_intent(s: &mut Session, i: &PairIntent, a: &str, b: &str) -> Outcome {
    let ix = s.execute_pair_ix(i, a, b).unwrap();
    s.send(&Session::with_budget(ix)).unwrap()
}

fn lots(s: &mut Session, a: &str, b: &str) -> (i64, i64) {
    let snap = s.snapshot(a, b).unwrap();
    (snap[0].base_lots, snap[1].base_lots)
}

fn collateral(s: &mut Session, a: &str, b: &str) -> f64 {
    s.snapshot(a, b).unwrap().iter().map(|l| l.collateral_usd).sum()
}

fn guard_error(o: &Outcome) -> String {
    o.error_name.clone().unwrap_or_else(|| format!("{:?}", o.error_detail))
}

fn phoenix_invokes(o: &Outcome) -> usize {
    let p = format!("Program {PROD_PHOENIX_PROGRAM_ID} invoke [2]");
    o.logs.iter().filter(|l| l.starts_with(&p)).count()
}

#[test]
fn success_open_and_close_one_transaction_each() {
    let e = engine();
    let mut s = session(&e);
    let c0 = collateral(&mut s, "SOL", "ETH");
    let q = s.preview(Operation::Open, "SOL", "ETH", 50.0, 3.0, 50).unwrap();
    let r = s.execute(&q.quote_id, &e).unwrap();
    assert_eq!(r.status, "pass", "{:?} {:?}", r.error_name, r.error_detail);
    assert!(r.logs.iter().any(|l| l.contains("spread-guard: PASS op=Open")));
    assert_eq!(
        (r.after[0].base_lots, r.after[1].base_lots),
        (q.legs[0].base_lots as i64, -(q.legs[1].base_lots as i64))
    );
    assert_eq!(r.fills.len(), 2);
    assert_eq!(r.fills[0].base_lots, q.legs[0].base_lots);
    assert_eq!(r.fills[1].base_lots, q.legs[1].base_lots);
    assert!(r.tx_bytes <= 1232, "tx {} bytes", r.tx_bytes);
    assert!(r.compute_units < 1_400_000);
    // Fees are real: the fixture charges a 5 bps taker fee, read back from each orderbook's fee counter.
    let fees: Vec<f64> = r
        .taker_fees_usd
        .iter()
        .map(|f| f.expect("fee counter readable"))
        .collect();
    println!(
        "taker fees per leg (USD): {fees:?}; notional {:?}",
        r.fills.iter().map(|f| f.notional_usd).collect::<Vec<_>>()
    );
    for (fee, fill) in fees.iter().zip(&r.fills) {
        let want = fill.notional_usd * 0.0005;
        assert!(
            (fee - want).abs() <= 0.01 + want * 0.01,
            "fee {fee} vs 5 bps of {}",
            fill.notional_usd
        );
    }
    let c1 = collateral(&mut s, "SOL", "ETH");
    println!("collateral before {c0} after {c1}");

    let q = s.preview(Operation::Close, "", "", 0.0, 0.0, 50).unwrap();
    let r = s.execute(&q.quote_id, &e).unwrap();
    assert_eq!(r.status, "pass", "{:?} {:?}", r.error_name, r.error_detail);
    assert!(r.after.iter().all(|l| l.base_lots == 0), "both legs flat after close");
    assert!(s.open.is_none());
    println!(
        "open+close receipts: {}",
        serde_json::to_string(
            &s.receipts
                .iter()
                .map(|r| (r.kind, r.status, r.compute_units, r.tx_bytes))
                .collect::<Vec<_>>()
        )
        .unwrap()
    );
}

#[test]
fn second_leg_fails_and_first_leg_rolls_back() {
    let e = engine();
    let mut s = session(&e);
    s.set_scenario("low_depth").unwrap();
    let q = s.preview(Operation::Open, "BTC", "SOL", 100.0, 2.0, 50).unwrap();
    let c0 = collateral(&mut s, "BTC", "SOL");
    let r = s.execute(&q.quote_id, &e).unwrap();
    assert_eq!(r.status, "failed");
    assert!(
        r.logs.iter().any(|l| l.contains("spread-guard: leg A fill")),
        "first leg executed inside the tx"
    );
    assert!(
        !r.logs.iter().any(|l| l.contains("spread-guard: leg B fill")),
        "second leg never filled"
    );
    assert!(
        r.error_name
            .as_deref()
            .unwrap_or("")
            .starts_with("OrderIocMinimumNotMet"),
        "{:?}",
        r.error_name
    );
    assert!(r.positions_unchanged);
    assert_eq!(
        collateral(&mut s, "BTC", "SOL"),
        c0,
        "collateral unchanged (only the network fee is paid, in SOL)"
    );
    assert!(s.open.is_none());
}

#[test]
fn guard_rejects_after_both_legs_on_open_and_close() {
    let e = engine();
    let mut s = session(&e);
    s.set_scenario("guard_bound").unwrap();
    let q = s.preview(Operation::Open, "SOL", "ETH", 50.0, 2.0, 50).unwrap();
    let r = s.execute(&q.quote_id, &e).unwrap();
    assert_eq!(r.status, "rejected");
    assert_eq!(r.error_code, Some(6066));
    assert_eq!(r.error_name.as_deref(), Some("SpreadOutOfBound"));
    assert!(
        r.first_leg_invoked && r.second_leg_invoked,
        "both trade invocations ran"
    );
    assert!(
        r.logs.iter().any(|l| l.contains("spread-guard: POST")),
        "Guard saw the post state before rejecting"
    );
    assert!(r.positions_unchanged);

    s.set_scenario("success").unwrap();
    let q = s.preview(Operation::Open, "SOL", "ETH", 50.0, 2.0, 50).unwrap();
    assert_eq!(s.execute(&q.quote_id, &e).unwrap().status, "pass");
    s.set_scenario("guard_bound").unwrap();
    let q = s.preview(Operation::Close, "", "", 0.0, 0.0, 50).unwrap();
    let r = s.execute(&q.quote_id, &e).unwrap();
    assert_eq!(r.error_name.as_deref(), Some("SpreadOutOfBound"));
    assert!(r.positions_unchanged, "pair still open after a rejected close");
    assert!(s.open.is_some());
}

#[test]
fn tight_residual_cap_rejects_entry() {
    let e = engine();
    let mut s = session(&e);
    let mut i = open_intent(&mut s, "SOL", "ETH");
    i.residual_cap_quote_lots = 0;
    let o = send_intent(&mut s, &i, "SOL", "ETH");
    assert_eq!(guard_error(&o), "ResidualOutOfBound");
    assert_eq!(lots(&mut s, "SOL", "ETH"), (0, 0));
}

#[test]
fn leg_price_bound_is_enforced_by_the_venue_or_the_guard() {
    let e = engine();
    let mut s = session(&e);
    let mut i = open_intent(&mut s, "SOL", "ETH");
    i.limit_ticks_a = i.limit_ticks_a * 90 / 100; // buy ceiling 10% below the book
    let o = send_intent(&mut s, &i, "SOL", "ETH");
    assert!(!o.ok);
    assert_eq!(lots(&mut s, "SOL", "ETH"), (0, 0));
}

#[test]
fn tamper_accounts_and_intents_fail_safely() {
    let e = engine();
    let mut s = session(&e);
    let slot = s.slot();
    s.ctx.svm.warp_to_slot(slot + 500);
    s.ctx
        .refresh_all_prices()
        .expect("re-publish oracle prices after the warp");
    let base = open_intent(&mut s, "SOL", "ETH");
    let ix = s.execute_pair_ix(&base, "SOL", "ETH").unwrap();
    let cases: Vec<(&str, Box<dyn Fn(&mut Instruction, &Session)>, &str)> = vec![
        (
            "swapped trader accounts",
            Box::new(|ix: &mut Instruction, _| ix.accounts.swap(7, 10)),
            "WrongTraderAccount",
        ),
        (
            "swapped markets",
            Box::new(|ix: &mut Instruction, _| {
                ix.accounts.swap(8, 11);
                ix.accounts.swap(9, 12);
            }),
            "WrongOrderbook",
        ),
        (
            "aliased orderbook",
            Box::new(|ix: &mut Instruction, _| ix.accounts[11] = ix.accounts[8].clone()),
            "SameMarket",
        ),
        (
            "wrong spline",
            Box::new(|ix: &mut Instruction, _| ix.accounts[9] = ix.accounts[12].clone()),
            "WrongSpline",
        ),
        (
            "wrong Phoenix program",
            Box::new(|ix: &mut Instruction, _| ix.accounts[3].pubkey = Pubkey::new_unique()),
            "WrongPhoenixProgram",
        ),
        (
            "system-owned fake perp asset map",
            Box::new(|ix: &mut Instruction, _| ix.accounts[6].pubkey = Pubkey::new_unique()),
            "WrongAccountOwner",
        ),
        (
            "fake GTI arena",
            Box::new(|ix: &mut Instruction, _| ix.accounts[13] = ix.accounts[14].clone()),
            "WrongArenaAccount",
        ),
        (
            "wrong receipt PDA",
            Box::new(|ix: &mut Instruction, _| ix.accounts[1].pubkey = Pubkey::new_unique()),
            "WrongReceipt",
        ),
        (
            "missing arena account",
            Box::new(|ix: &mut Instruction, _| {
                ix.accounts.pop();
            }),
            "AccountCount",
        ),
    ];
    for (label, mutate, want) in cases {
        let mut bad = ix.clone();
        mutate(&mut bad, &s);
        let o = s.send(&Session::with_budget(bad)).unwrap();
        assert!(!o.ok, "{label} must fail");
        assert_eq!(guard_error(&o), want, "{label}");
        assert_eq!(
            phoenix_invokes(&o),
            0,
            "{label}: no Phoenix call before the account checks"
        );
    }
    let intents: Vec<(&str, PairIntent, &str)> = vec![
        (
            "expired",
            PairIntent {
                expiry_slot: s.slot() - 1,
                ..base
            },
            "IntentExpired",
        ),
        (
            "same subaccount",
            PairIntent {
                subaccount_b: base.subaccount_a,
                ..base
            },
            "SameTraderAccount",
        ),
        (
            "same market",
            PairIntent {
                asset_b: base.asset_a,
                ..base
            },
            "SameMarket",
        ),
        ("zero lots", PairIntent { lots_a: 0, ..base }, "ZeroLots"),
        ("bad version", PairIntent { version: 9, ..base }, "UnsupportedVersion"),
        ("wrong asset id", PairIntent { asset_a: 77, ..base }, "WrongOrderbook"),
        (
            "close without a pair",
            PairIntent {
                operation: Operation::Close,
                ..base
            },
            "CloseMismatch",
        ),
    ];
    for (label, intent, want) in intents {
        let ix = s.execute_pair_ix(&intent, "SOL", "ETH").unwrap();
        let o = s.send(&Session::with_budget(ix)).unwrap();
        assert_eq!(guard_error(&o), want, "{label}");
    }
    // Garbage instruction data.
    let mut bad = ix.clone();
    bad.data.truncate(12);
    let o = s.send(&Session::with_budget(bad)).unwrap();
    assert!(!o.ok);
    assert_eq!(lots(&mut s, "SOL", "ETH"), (0, 0), "nothing ever changed");
}

#[test]
fn signer_checks() {
    let e = engine();
    let mut s = session(&e);
    let i = open_intent(&mut s, "SOL", "ETH");
    // Wallet not marked as signer (someone else pays the fee, so the wallet is not a signer by accident).
    let payer = Keypair::new();
    s.ctx.svm.airdrop(&payer.pubkey(), 1_000_000_000).unwrap();
    let mut ix = s.execute_pair_ix(&i, "SOL", "ETH").unwrap();
    ix.accounts[0].is_signer = false;
    let (tx, n) = s
        .sign_with(&payer.pubkey(), &Session::with_budget(ix), &[&payer])
        .unwrap();
    let o = s.send_signed(tx, n).unwrap();
    assert_eq!(guard_error(&o), "WalletMustSign");

    // A stranger signs for the local wallet's subaccounts: the trader PDAs are not theirs.
    let stranger = Keypair::new();
    s.ctx.svm.airdrop(&stranger.pubkey(), 1_000_000_000).unwrap();
    let mut ix = s.execute_pair_ix(&i, "SOL", "ETH").unwrap();
    ix.accounts[0] = AccountMeta::new(stranger.pubkey(), true);
    ix.accounts[1].pubkey = pulse_spread_guard::state::receipt_pda(
        &Pubkey::new_from_array(pulse_spread_guard::ID),
        &stranger.pubkey(),
        i.nonce,
    )
    .0;
    let (tx, n) = s.sign(&Session::with_budget(ix), &[&stranger]).unwrap();
    let o = s.send_signed(tx, n).unwrap();
    assert_eq!(guard_error(&o), "WrongTraderAccount");

    // A transaction missing the wallet's signature is refused by the VM itself (signature checks are on).
    let ix = s.execute_pair_ix(&i, "SOL", "ETH").unwrap();
    let (mut tx, n) = s.sign(&Session::with_budget(ix), &[]).unwrap();
    tx.signatures[0] = solana_signature::Signature::default();
    let o = s.send_signed(tx, n).unwrap();
    assert!(!o.ok, "unsigned transaction must not execute");
    assert_eq!(lots(&mut s, "SOL", "ETH"), (0, 0));
}

#[test]
fn duplicate_intent_and_receipt_reclaim() {
    let e = engine();
    let mut s = session(&e);
    let open = open_intent(&mut s, "SOL", "ETH");
    assert!(send_intent(&mut s, &open, "SOL", "ETH").ok);
    s.open = Some(pulse_phoenix_harness::engine::OpenPair {
        entry_ratio: 0.0,
        entry_run_id: String::new(),
        leverage: 2.0,
        long_symbol: "SOL".into(),
        lots_a: open.lots_a,
        lots_b: open.lots_b,
        margin_usd_per_leg: 50.0,
        short_symbol: "ETH".into(),
    });
    // Same intent again while the pair is open: entry must be flat.
    assert_eq!(guard_error(&send_intent(&mut s, &open, "SOL", "ETH")), "EntryNotFlat");
    // Close the pair, then replay the old open intent with a fresh blockhash: the receipt blocks it.
    s.preview(Operation::Close, "", "", 0.0, 0.0, 50).unwrap();
    let mut close = s.quote.clone().unwrap().1;
    close.nonce = 9_001;
    assert!(send_intent(&mut s, &close, "SOL", "ETH").ok);
    assert_eq!(lots(&mut s, "SOL", "ETH"), (0, 0));
    assert_eq!(
        guard_error(&send_intent(&mut s, &open, "SOL", "ETH")),
        "DuplicateIntent"
    );

    // Reclaim: refused before expiry, allowed after, and the rent comes back.
    let wallet = s.wallet.pubkey();
    let receipt = s.receipt_pda(open.nonce);
    let reclaim = Instruction {
        accounts: vec![AccountMeta::new(wallet, true), AccountMeta::new(receipt, false)],
        data: discriminator::RECLAIM_RECEIPT.to_vec(),
        program_id: Pubkey::new_from_array(pulse_spread_guard::ID),
    };
    assert_eq!(guard_error(&s.send(&[reclaim.clone()]).unwrap()), "ReceiptNotExpired");
    let slot = s.slot();
    s.ctx.svm.warp_to_slot(open.expiry_slot.max(slot) + 1);
    let rent = s.ctx.svm.get_balance(&receipt).unwrap();
    let before = s.ctx.svm.get_balance(&wallet).unwrap();
    let o = s.send(&[reclaim]).unwrap();
    assert!(o.ok, "{:?}", o.error_detail);
    assert!(s.ctx.svm.get_balance(&receipt).unwrap_or(0) == 0);
    assert_eq!(s.ctx.svm.get_balance(&wallet).unwrap(), before + rent - o.fee);
    // After expiry the old intent is dead for good.
    assert_eq!(guard_error(&send_intent(&mut s, &open, "SOL", "ETH")), "IntentExpired");
}

#[test]
fn close_must_name_the_exact_open_lots() {
    let e = engine();
    let mut s = session(&e);
    let q = s.preview(Operation::Open, "ETH", "BTC", 100.0, 2.0, 50).unwrap();
    assert_eq!(s.execute(&q.quote_id, &e).unwrap().status, "pass");
    s.preview(Operation::Close, "", "", 0.0, 0.0, 50).unwrap();
    let mut close = s.quote.clone().unwrap().1;
    close.nonce = 7_777;
    close.lots_a -= 1;
    assert_eq!(guard_error(&send_intent(&mut s, &close, "ETH", "BTC")), "CloseMismatch");
    close.lots_a += 2;
    assert_eq!(guard_error(&send_intent(&mut s, &close, "ETH", "BTC")), "CloseMismatch");
}

#[test]
fn sessions_are_isolated_and_reset_only_touches_one() {
    let e = engine();
    let mut a = e.new_session("owner-a", None).unwrap();
    let mut b = e.new_session("owner-b", None).unwrap();
    let q = a.preview(Operation::Open, "SOL", "ETH", 50.0, 2.0, 50).unwrap();
    assert_eq!(a.execute(&q.quote_id, &e).unwrap().status, "pass");
    assert_ne!(lots(&mut a, "SOL", "ETH"), (0, 0));
    assert_eq!(lots(&mut b, "SOL", "ETH"), (0, 0), "another session's VM is untouched");
    // A quote from one session cannot execute in another.
    let qb = b.preview(Operation::Open, "SOL", "ETH", 50.0, 2.0, 50).unwrap();
    a.preview(Operation::Close, "", "", 0.0, 0.0, 50).unwrap();
    assert_eq!(a.execute(&qb.quote_id, &e).unwrap_err().code, "quote_mismatch");
    // Reset = a fresh VM for that session id only.
    let id = a.id.clone();
    let mut a2 = e.new_session("owner-a", Some(id.clone())).unwrap();
    assert_eq!(a2.id, id);
    assert_eq!(lots(&mut a2, "SOL", "ETH"), (0, 0));
    assert!(a2.receipts.is_empty());
}

#[test]
fn stale_or_expired_quotes_are_refused() {
    let e = engine();
    let mut s = session(&e);
    let q = s.preview(Operation::Open, "SOL", "ETH", 50.0, 2.0, 50).unwrap();
    s.set_scenario("success").unwrap(); // any state change bumps the version and drops the quote
    assert_eq!(s.execute(&q.quote_id, &e).unwrap_err().code, "no_quote");
    let q = s.preview(Operation::Open, "SOL", "ETH", 50.0, 2.0, 50).unwrap();
    let slot = s.slot();
    s.ctx.svm.warp_to_slot(slot + 1_000);
    assert_eq!(s.execute(&q.quote_id, &e).unwrap_err().code, "quote_expired");
}
