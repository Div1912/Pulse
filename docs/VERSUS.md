# Pulse Versus — Atomic Spread Guard and Sandbox

Versus lets a person trade which asset beats the other (long A / short B) instead of guessing market direction.
This document covers the parts built from the "Pulse Versus / Sandbox Setup" guide (pages 11–18): the Spread Guard
program, the local Sandbox, the demo API and the Versus screen. Existing Pulse (spot, perps, Practice, alerts) is
untouched and still mainnet.

Status: **Sandbox only. Not audited. No mainnet Guard deployment. Versus Live is off.**

---

## 1. What was built

| Path | What it is |
|---|---|
| `programs/spread-guard/` | Rust SBF program (pinocchio + Rise SDK `cpi`). One instruction, `execute_pair`, plus `reclaim_receipt`. Typed errors 6000+. 11 unit tests. |
| `sandbox/phoenix-harness/` | Separate Cargo workspace. Loads the real deployed Phoenix programs and the Guard into LiteSVM, runs a loopback HTTP API, and holds the acceptance tests. |
| `sandbox/phoenix-programs.lock.json` | Program ids, sha256, size and retrieval slot of the Phoenix binaries. The harness refuses to start if a file differs. |
| `sandbox/scripts/fetch-phoenix-programs.mjs` | One-time, read-only download of the deployed Phoenix programs (two account reads per program, no transaction, no key). |
| `sandbox/setup-ubuntu.sh`, `sandbox/run-harness.sh` | Toolchain setup for Ubuntu/WSL and the fail-closed launcher. |
| `server/src/services/versus-sandbox.ts`, `server/src/routes/versus-sandbox.ts` | Demo-only relay to the harness. Mounted only when `VERSUS_SANDBOX_ENABLED=true`. 8 tests. |
| `src/features/versus/` and `src/app/perps/versus.tsx` | Versus screen: Sandbox banner, pair picker, quote, one approval, receipt viewer, scenarios. Hidden unless the build sets the Sandbox variables. |
| `sandbox/evidence/` | Actual output of the runs listed in section 6. |

## 2. How one guarded transaction works

```
App (Versus, Sandbox build) ── one approval ──▶ demo Pulse server /versus/sandbox ──▶ harness 127.0.0.1:8788
                                                                                     │
                     one v0 transaction: [compute budget, Guard.execute_pair]  ◀─────┘ signed with the local
                                                                                       fixture key in LiteSVM
Guard.execute_pair
  1. intent checks (version, expiry, distinct markets and subaccounts, lots, limits, arena counts)
  2. account checks (pinned Phoenix id, log authority, global config, owners, trader PDAs from the signing wallet,
     orderbook asset ids, spline PDAs, GTI/ATB PDAs, receipt PDA)
  3. PRE snapshot of both isolated subaccounts (ATB if hot, trader account if cold; never both added)
  4. receipt PDA (wallet, nonce) created → blocks replay while the intent is live
  5. CPI Phoenix PlaceMarketOrder leg A → read matching-engine return data
  6. CPI Phoenix PlaceMarketOrder leg B → read matching-engine return data
  7. POST snapshot, then: exact lots, exact signed position deltas, flat after close, no unrelated positions or
     resting orders, per-leg worst price, executed price ratio bound, entry dollar-gap cap
  PASS → both legs commit.  Any error → Solana reverts everything, including leg A.
```

Executed prices come from Phoenix's own CPI return data (`quote_in/base_in/quote_out/base_out`), never from mark
prices. The ratio pA/pB is compared by checked u128 cross-multiplication after base-lot decimal normalisation.

What the Guard does **not** promise: continuous hedging, profit, liquidation prevention or a maximum loss. It does
not cap fees (the harness reports the real taker fee from each orderbook's fee counter).

## 3. Design choices worth knowing

- Isolated legs: leg A trades on subaccount 1 and leg B on subaccount 2 of the same wallet (PDA index 0). The Guard
  derives both PDAs from the signer, so a stranger cannot point it at someone else's accounts.
- Close is reduce-only and must name the exact open lots (`CloseMismatch` otherwise). No dollar-gap cap on close.
- Receipts: 58-byte PDA per (wallet, nonce), rent paid by the wallet. `reclaim_receipt` returns the rent once the
  intent's expiry slot has passed; after that the intent is dead by expiry.
- Program id `63rjkajGjZwXfUmLyntds5fLhikacLNXZK4L5os5ErMK` (declared in `lib.rs`). The deploy keypair is not in git;
  no deployment is needed for the Sandbox.
- The local VM's slot only moves when a test warps it, so quotes also expire after 60 s of wall-clock time.
- Fixture: generated Phoenix exchange (SOL, BTC + ETH at $150 / $100,000 / $3,000), default spline liquidity,
  5 bps taker fee, one actor with 10,000 fake USDC and $2,000 in each of two isolated children.

## 4. Running it (demo laptop)

Pinned versions: Rise SDK `417dd17d97ebb88fc8491766e9016343451fa249` (crates 0.21.1), Agave `v4.4.2`
(cargo-build-sbf 4.5.0, platform-tools v1.57, Rust 1.95 for SBF), host Rust stable, LiteSVM 0.16.0.

```bash
# Ubuntu / WSL, once
cd /mnt/d/pulse
bash sandbox/setup-ubuntu.sh

# Windows or Ubuntu, once (read-only download, hashes must match the lock file)
node sandbox/scripts/fetch-phoenix-programs.mjs

# Ubuntu / WSL, each demo
cp sandbox/harness.env.example sandbox/.env.harness   # set VERSUS_SANDBOX_TOKEN (24+ random chars)
bash sandbox/run-harness.sh --test                    # acceptance tests, then the harness on 127.0.0.1:8788
```

Demo Pulse server (a second process; never the Railway one):

```powershell
cd D:\pulse\server
copy .env.versus-demo.example .env.versus-demo   # same VERSUS_SANDBOX_TOKEN as the harness
npm run versus:demo                              # logs "Versus Sandbox: ON (demo only ...)"
```

Internal demo app build (the normal build leaves both unset, so Versus is hidden):

```
EXPO_PUBLIC_VERSUS_SANDBOX_ENABLED=true
EXPO_PUBLIC_VERSUS_SANDBOX_API_URL=http://127.0.0.1:8787
adb reverse tcp:8787 tcp:8787
```

The app keeps `EXPO_PUBLIC_API_URL` (Railway) for everything else; only Versus calls go to the Sandbox base.
If the WSL harness is not reachable from Windows on 127.0.0.1, run the demo server inside WSL too.

## 5. Isolation and fail-closed rules (as implemented)

- Harness: refuses to start if `VERSUS_SANDBOX_ENABLED` is not true, `VERSUS_LIVE_ENABLED=true`,
  `PHOENIX_MAINNET_BPF_PROGRAMS` is set, the bind address is not loopback, the token is short, an artifact is
  missing or differs from the lock, or the start-up self-test (guarded open + close) fails. It has no RPC or
  broadcast client and makes no outbound connection. Signature and blockhash checks stay on.
- Server: routes exist only when enabled; refuses a non-loopback harness URL; forwards only allow-listed fields;
  requires `environment: "sandbox"` on preview/open/close; harness down → `503 sandbox_unavailable` (no fallback to
  Practice or mainnet); harness crash → 502. The service token never leaves the server.
- Sessions: bound to the owner (`w_<wallet>` when the demo server verifies the sign-in, otherwise `d_<device id>`),
  one VM per session, mutations serialized, idempotency keys replay the same receipt, quotes bound to session,
  state version and expiry. Reset rebuilds only that session's VM.

## 6. Gates and evidence

| Gate | Status | Evidence |
|---|---|---|
| A — pinned fixture boots, real programs, no skips | ✅ local | Upstream example-program integration tests 7/7 with `RISE_SDK_LOCALNET_REQUIRE_PROGRAMS=1`; harness self-test |
| B — Guard + separate demo API, health reports hashes | ✅ local | `sandbox/evidence/harness-health.json`; server tests (8) |
| C — success, forced rejection, isolation with logs | ✅ local, 🧪 device | `sandbox/evidence/acceptance-cloud-run.txt` (11/11), `sandbox/evidence/sandbox-evidence-run.json` |
| Device / restart on Seeker | 🧪 not yet | Needs an Android recording |
| Mainnet capability spike, audit, live | ❌ not started | Versus Live stays off |

Measured in the local VM: open ≈ 145k CU, close ≈ 152k CU, v0 transaction 760 bytes (limit 1,232).

Acceptance tests (`sandbox/phoenix-harness/tests/acceptance.rs`):

1. Success open and close, one transaction each, exact deltas, flat after close, 5 bps fees read back.
2. Second leg fails (liquidity pulled): leg A fill is in the logs, Phoenix `OrderIocMinimumNotMet`, positions and
   collateral unchanged.
3. Guard rejects after both legs (bound 1% tighter), on open and on close: `SpreadOutOfBound (6066)`, rollback.
4. Residual cap 0 → `ResidualOutOfBound`. Leg price ceiling 10% below book → refused, nothing changes.
5. Tamper: swapped trader accounts, swapped markets, aliased orderbook, wrong spline, wrong Phoenix id, system-owned
   fake perp asset map, fake GTI, wrong receipt, missing arena, expired, same subaccount, same market, zero lots, bad
   version, wrong asset id, close without a pair, garbage data. Each fails with its typed error and no Phoenix call.
6. Signers: wallet not signing → `WalletMustSign`; stranger signing for these subaccounts → `WrongTraderAccount`;
   missing signature → refused by the VM.
7. Duplicate intent → `DuplicateIntent`; reclaim before expiry → `ReceiptNotExpired`; after expiry rent returns and
   the intent is dead (`IntentExpired`).
8. Close with the wrong lots → `CloseMismatch`. Sessions isolated; reset touches one session. Stale or expired
   quotes refused.

A local signature is not a Solscan transaction. No mainnet claim is made from any Sandbox result.

## 7. Not done (next gates)

- Phone run and screen recording on Seeker (gate C device part).
- Mainnet: CPI compatibility with the deployed flow on mainnet accounts, MWA one-approval signing, account sizes,
  compute and price evidence, independent audit, then a gated pilot ($5 margin per leg policy).
- Seeker wallet message authentication for Sandbox owners (today: verified sign-in or device id).
- Chart-based pair history (CoinGecko ratio) is not part of this Sandbox work.
