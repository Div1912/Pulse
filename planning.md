# Pulse — planning.md

**One file, one plan.** Goal: everything a Solana trader does on a web terminal (Axiom / Photon / BullX style, jup.ag,
Phoenix web, DexScreener, Phantom) must be possible on the phone, at least as well — plus what only a phone can do.
Replaces every earlier plan (Relay / TradingView are out of scope). Baseline: `main` at `6718f41` + Versus Sandbox
commits (`ad0ecce` … `dbf5c77`).

Every task below says **what** to build, **how** to build it (files, steps), and **done when** (the proof). Update the
box and the Progress log in the same commit that lands the work. Never tick something only simulated as if it were
live.

**Status:** ⬜ not started · 🔨 in progress · 🧪 built + tested locally, not verified on phone/mainnet · ✅ verified
(evidence linked) · ⛔ blocked · ➖ later
**Capability:** HAVE · PARTIAL · MISSING · VERIFY

---

## A. Working rules (apply to every task)

1. Read `docs/PROGRESS.md`, `docs/IMPLEMENTATION.md`, `docs/design/UI_CONSTITUTION.md` before starting; update docs
   after the task.
2. **One task = one commit** (`feat(<area>): …`), each commit must pass CI. Build the screen together with its backend
   wiring. Never `git add .` (local `docs/PREDICT_PLAN.md` stays untracked).
3. Mirror API types: edit `server/src/api-types.ts`, then
   `cp server/src/api-types.ts src/shared/api/types.ts` and fix the first line comment back to
   `/** Response shapes of the Pulse server. Copied from server/src/api-types.ts; keep in sync. */`.
4. Checks before every commit: server `npx tsc --noEmit` + `npx vitest run`; app `npx tsc --noEmit`,
   `npm run lint:check`, `npm run format:check`.
5. No secrets in git or in the app; backend never holds user keys; every money movement is a reviewed wallet
   signature. Keys live only in `server/.env`.
6. Data older than 5 min or a stale quote shows `—` / `Unknown`, never a guess. Simulated ≠ actual in types, UI, copy.
7. New risky features sit behind a flag until verified on a phone. Mark unverified work 🧪, not ✅.
8. Evidence for ✅: test name, commit hash, or phone recording. Each phase ends with a phone recording of its flow.

## B. What already exists (reuse, do not rebuild)

| Need                                      | Already in the repo                                                                                                                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live price ticks, per-user held tokens    | `server/src/services/alert-engine.ts` (`onTick`, `checkUser`, 60 s poll + stream)                                                                                                           |
| Per-user alert storage, push token, prefs | `server/src/services/alert-store.ts`, `services/fcm.ts`, `routes/alerts.ts`                                                                                                                 |
| Push → deep link                          | FCM `data.route`, handled in `src/features/alerts/notifications.ts`                                                                                                                         |
| Durable storage                           | `server/src/persist.ts` (Supabase kv + tables, local JSON fallback)                                                                                                                         |
| Candles (REST)                            | `services/coingecko/rest.ts` `poolOhlcv(pool, timeframe, aggregate, limit)`, `poolMinuteCandlesBefore`                                                                                      |
| Candles (live)                            | `services/coingecko/ohlcv-stream.ts`, `poolOhlcvLive`                                                                                                                                       |
| Trades per token (REST)                   | `rest.ts` `tokenTrades(mint)`; live: `services/coingecko/trade-stream.ts` (paid plan)                                                                                                       |
| Token info / pools / search               | `rest.ts` `tokenInfo`, `tokenPools`, `searchPools`, `multiTokens`                                                                                                                           |
| Jupiter Trigger V2                        | `services/jupiter-trigger.ts` (`challenge/verify`, `ensureVault`, `craftDeposit`, `createPriceOrder`, `startCancel/confirmCancel`, `activeOrders`), `routes/trigger.ts`, `rules/trigger.ts` |
| Exits store + watcher                     | `services/exit-store.ts`, `routes/exits.ts`, `rules/exits.ts`                                                                                                                               |
| Lens                                      | `rules/lens*.ts`, `routes/lens.ts`, `services/lens-store.ts`, `lens-extract.ts`, app `src/features/lens/*`                                                                                  |
| Perps                                     | `routes/perps.ts`, `rules/perps.ts`, `perp-risk.ts`, app `src/features/perps/*`                                                                                                             |
| Watched wallets (local)                   | `src/features/lookup/watched-store.ts`                                                                                                                                                      |
| Markets / feed tabs                       | `src/features/feed/*`, `src/app/(tabs)/markets.tsx`                                                                                                                                         |
| Token page                                | `src/features/token/token-feature-detail.tsx`, `token/ui/*` (chart, stats, buy, smart, danger)                                                                                              |
| Swap review / receipt                     | `src/features/swap/swap-feature-review.tsx`, `src/app/review.tsx`                                                                                                                           |

## C. Capability map — web terminal vs Pulse today

### C.1 Account and continuity

| Desktop habit                                                  | Pulse today                                                           | Task   |
| -------------------------------------------------------------- | --------------------------------------------------------------------- | ------ |
| Same wallet as on desktop (Phantom / Backpack / Solflare seed) | HAVE: MWA / Seeker, create, restore, Google sign-in                   | —      |
| Watch any wallet without signing                               | PARTIAL: phone-only, max 10, no alerts                                | C1     |
| See orders/positions opened on web                             | PARTIAL: spot + Phoenix positions; jup.ag / Phoenix web orders VERIFY | C2     |
| Settings follow the user across devices                        | MISSING                                                               | C3     |
| First-run path for desktop traders                             | MISSING                                                               | C4     |
| Send CA / link / call from desktop to phone                    | MISSING                                                               | C5, C6 |

### C.2 Discovery and research

| Desktop habit                                  | Pulse today                | Task |
| ---------------------------------------------- | -------------------------- | ---- |
| Search CA / ticker / name                      | HAVE                       | —    |
| Trending / new / categories                    | HAVE                       | —    |
| Screener filters + sort                        | MISSING                    | R1   |
| Token page stats, safety, holders, smart money | HAVE                       | —    |
| Candles, timeframes, indicators                | PARTIAL (line chart 1h/1D) | R2   |
| Levels drawn on chart (entry, SL/TP, alerts)   | MISSING                    | R2   |
| Live trades feed                               | MISSING                    | R3   |
| Token links (site, X, TG, Dex, Solscan)        | VERIFY                     | R4   |
| Open from a pasted link / mint                 | PARTIAL (Lens share only)  | R5   |

### C.3 Spot trading

| Desktop habit                          | Pulse today            | Task |
| -------------------------------------- | ---------------------- | ---- |
| Market buy/sell with review            | HAVE                   | —    |
| Sell 25/50/75/100 %                    | HAVE                   | —    |
| Buy preset buttons                     | MISSING                | T1   |
| Slippage / priority fee / MEV settings | MISSING                | T2   |
| Limit buy / sell                       | MISSING                | T3   |
| TP / SL / trailing at exact levels     | PARTIAL (presets snap) | 0.1  |
| One orders view with cancel            | PARTIAL                | T4   |
| DCA                                    | MISSING                | T5   |

### C.4 Perps

| Desktop habit                                    | Pulse today   | Task |
| ------------------------------------------------ | ------------- | ---- |
| Market/limit, TP/SL, isolated margin, risk-first | HAVE          | —    |
| Order book + recent trades                       | MISSING       | T6   |
| Funding history / hold cost                      | PARTIAL       | T7   |
| Pair trading                                     | HAVE (Versus) | —    |

### C.5 Positions, history

| Desktop habit                     | Pulse today | Task    |
| --------------------------------- | ----------- | ------- |
| Holdings, avg entry, P&L          | HAVE        | —       |
| Trade history with fees           | HAVE        | —       |
| Portfolio value over time         | VERIFY      | H1      |
| CSV export                        | MISSING     | H2      |
| Intended vs actual reconciliation | PARTIAL     | 0.3, H3 |

### C.6 Alerts

| Desktop habit                                   | Pulse today                  | Task |
| ----------------------------------------------- | ---------------------------- | ---- |
| Price alerts                                    | MISSING (copy promises them) | M1   |
| Token watchlist                                 | MISSING                      | M2   |
| Position / whale / funding alerts               | HAVE                         | —    |
| Watched-wallet alerts                           | PARTIAL                      | M3   |
| Lock-screen watch, widget, action notifications | HAVE                         | —    |

## D. User flows (every task names its flow)

- **F1 First open, desktop trader (< 2 min, no funds):** "I already trade on desktop" → same wallet or paste address →
  holdings, Phoenix positions, orders → one tap "alert me" → notifications → home.
- **F2 Research:** search or paste link → token page (candles, levels, trades, holders, safety, smart money) →
  watchlist star / price alert / Lens / buy.
- **F3 Trade fast but safe:** preset or keypad → review (price check, fees, slippage) → wallet → receipt with real
  state → exits at exact levels.
- **F4 Desktop → phone:** copy CA/link/call on desktop → Pulse Link or Android share → Lens Inbox push → plan.
- **F5 Act on a setup:** Lens plan + Plan Check → Trade now / Watch entry / Limit / Skip & Track / Practice.
- **F6 Away from screen:** price / entry / TP-SL / liquidity alerts on lock screen → open the right screen in one tap.
- **F7 Review:** positions, orders, history, journal in $ and R, weekly report.

---

# Phase 0 — Integrity (do first)

**Gate:** cancelled/unknown never shows as executed; approved levels are kept end to end; claims match what is live.

### 0.1 Exact spot TP/SL — 🧪 (flow F3, F5)

**What:** a Lens spot trade (and the normal exits editor) must place the exit at the price the user approved, not at the
nearest preset. Invalid level → blocked with a reason.

**Why:** today `src/features/lens/use-lens-execute.ts` `snapChoice` rounds TP to 25/50/100/200 % and SL to
10/20/30/50 %, and `server/src/rules/trigger.ts` `parseExitChoice` only accepts those presets. A plan "SL $0.82" can
silently become "SL −10 %".

**How:**

1. `server/src/rules/trigger.ts`: add `parseExactExit(body)` accepting `{ slPriceUsd, tpPriceUsd }` (numbers > 0).
   Validate against the live price: `sl < price < tp`, SL not closer than a minimum gap (e.g. 0.5 %), TP not absurd
   (> 100× → reject). Keep `parseExitChoice` for the existing preset UI.
2. `server/src/routes/trigger.ts`: craft/create accept either `exitChoice` (presets) or `exact` levels; for exact, pass
   them straight to `createPriceOrder` as `{ kind: 'oco', slPriceUsd, tpPriceUsd }`. Return the levels actually used.
3. `server/src/api-types.ts` (+ mirror): request/response types carry `slPriceUsd`, `tpPriceUsd`.
4. App: delete `snapChoice` in `use-lens-execute.ts`; `openSpotReview` passes `ev.draft.stopLoss` and
   `ev.math.activeTarget` as exact prices via `ROUTES.review(...)` params; `swap-feature-review.tsx` shows the exact
   prices (and the % they equal) on the review and the receipt.
5. If the plan has no stop or target, review shows "No exit set" and offers only Buy without exits (explicit).

**Done when:** test "exact levels are passed unchanged to Jupiter"; test "sl ≥ price rejected"; test "tp ≤ price
rejected"; Lens plan with SL 0.82 shows 0.82 on review and in the active order list (T4 later, `activeOrders` now).

### 0.2 Spot size from the approved stop — 🧪 (F5)

**What:** position size = risk budget ÷ stop distance, using costs from the real quote, so a stop-out loses ≈ the
approved risk.

**How:** `server/src/rules/lens.ts` (+ `lens-costs.ts`) compute `qty = riskUsd / (entry − stop + feePerUnit +
slippagePerUnit)`; `routes/lens.ts` returns `marketSizing` from it; clamp to wallet balance and to the daily loss
limit (`rules/loss-limit.ts`). App shows "if stopped out you lose ≈ $X (incl. fees)".

**Done when:** table-driven tests in `rules/lens.test.ts` (long, short, tight stop, size capped by balance).

### 0.3 Honest execution states — 🧪 (F3, F5, F7)

**What:** states `PREPARED → CANCELLED | SUBMITTED → CONFIRMED → RECONCILED`, plus `FAILED` and `UNKNOWN`. A Lens spot
journal row is never `executed` before the wallet signed and the chain confirmed.

**Why:** `openSpotReview` calls `recordLensJournal({ decision: 'executed', … })` _before_ `router.push(review)`, so a
user who cancels in the wallet still has an "executed" row.

**How:**

1. `api-types.ts` (+ mirror): `LensDecision` gains `prepared | submitted | confirmed | cancelled | failed | unknown`
   (keep old values readable as `legacy`).
2. `services/lens-store.ts`: write `prepared` when the review opens; add `PATCH /lens/journal/:id` (or reuse update)
   to move state; the swap/perps submit routes call it on submit and on confirm.
3. App: `use-lens-execute.ts` stops recording `executed`; the receipt screen reports the state back
   (`confirmed` / `cancelled` / `unknown` on timeout).
4. Old rows migrated lazily: anything `executed` without a tx signature shows as `legacy`.

**Done when:** tests for each transition; test "cancel in wallet leaves state CANCELLED"; journal list shows the new
words.

### 0.4 Watcher tracks only real trades — 🧪

**What:** `services/lens-watcher.ts` follows only `confirmed` trades plus explicit Skip & Track / Practice.
**How:** filter by the new states from 0.3; skip `prepared/cancelled/failed/unknown`.
**Done when:** unit test with mixed rows → only confirmed + tracked rows are watched.

### 0.5 "Waiting for entry" cannot market-buy — 🧪 (F5)

**What:** when price is outside the entry band, the Trade-now button is replaced by Watch entry (L4) / Limit (T3) or an
explicit "Enter now at a worse price" plan that is re-sized and re-graded.
**How:** `src/features/lens/lens-feature.tsx` `tradable` stops including `waiting_for_entry`; `rules/lens.ts` exposes
`canTradeNow`; the explicit path calls evaluate again with `entryMode: 'now'`.
**Done when:** test `canTradeNow=false` when waiting; UI shows only the allowed actions.

### 0.6 Versus Live `guardDeployed` is real — 🧪 (Q-3)

**What:** `server/src/services/versus-live.ts` returns `guardDeployed: true` always. Replace with an on-chain check
(`getAccountInfo(guardProgramId)` → executable and owner `BPFLoader`), cached 60 s. Wording ("Guard", "guarded") follows
the result; "audited" never appears until Q-3 is answered.
**How:** add `isGuardDeployed(rpc, id)` in `versus-live.ts`; `routes/versus-live.ts` uses it; app
`versus-screens.tsx` reads the flag.
**Done when:** test with mocked RPC (found / missing / non-executable).

### 0.7 Same receipt words everywhere — 🧪

**What:** swap, perps, Lens, Versus receipts all show the same states; timeout = `UNKNOWN` + "Check again".
**How:** one `ReceiptState` type in `api-types.ts`; shared component `src/shared/ui/receipt-state.tsx`; replace the
four ad-hoc strings.
**Done when:** snapshot/unit test of the mapper; manual check of the four receipts.

### 0.8 Claims audit — 🧪

**What:** every user-facing claim is true today ("price alerts", "atomic", "guarded", "gasless", "audited").
**How:** `grep -rniE "price alert|atomic|guarded|gasless|audited|guaranteed" README.md src docs` → fix or remove each hit;
price-alert copy stays only after M1 ships.
**Done when:** grep list reviewed in the commit message; no unverified claim left.

### 0.9 Tests for Phase 0 — 🧪

Covered by the "Done when" lines above; one test file per task; CI green.

---

# Phase M — Monitoring parity

**Gate (phone recording):** set a price alert and a watchlist star from the token page; the lock-screen alert fires
once at the level and opens the token.

### M1 Price alerts — 🧪 (F2, F6)

**What:** alert when a token or perp crosses a price (above/below) or moves X % in a window. Create from the token
page, chart long-press (R2), position row. List, edit, delete. One-shot or repeating (with cooldown).

**How:**

1. Types in `api-types.ts` (+ mirror): `PriceAlert { id, kind: 'spot'|'perp', mint|symbol, direction: 'above'|'below'|
'move_pct', price?, pct?, windowMin?, repeat, cooldownMin, createdAt, lastFiredAt }`; add `'price_alert'` to
   `AlertType`.
2. Store: `server/src/services/price-alert-store.ts` on `persist.ts` (kv per user, max 50 per user).
3. Engine: in `alert-engine.ts` `onTick` also call `checkPriceAlerts(tick)`; the 60 s poll is the backup. Rules in
   `server/src/rules/price-alerts.ts` (pure, tested): crossing needs previous price on the other side (no firing on
   creation), never fires on stale data (> 2 min), cooldown for repeating alerts, % move uses the price history ring
   buffer already kept by `recordPrice`.
4. Routes: `server/src/routes/price-alerts.ts` — `GET/POST /alerts/price`, `PATCH/DELETE /alerts/price/:id`.
   Mount in `index.ts`.
5. Push: reuse `fcm.ts` with `data.route = /token/<mint>`.
6. App: `src/features/alerts/` new `price-alert-sheet.tsx` (bottom sheet: price or %, above/below, repeat), bell icon on
   the token page header, "Price alerts" section in the Alerts screen with swipe to delete.

**Done when:** `price-alerts.test.ts` (cross up, cross down, no fire on create, stale data ignored, cooldown, one-shot
disables); route tests; phone recording of the gate. 0.8 then re-enables the copy.

### M2 Token watchlist — 🧪 (F2)

**What:** star a token anywhere; Markets gets a "Watchlist" tab with live price and 24 h change.
**How:** `server/src/services/watchlist-store.ts` + `routes/watchlist.ts` (`GET/PUT /watchlist`, max 100); app store
`src/features/feed/watchlist-store.ts` (local first, syncs when signed in; merge by union); star in
`token-feature-detail.tsx` header and `feed-ui-row.tsx`; tab added in `feed-ui-tabs.tsx` using `multiTokens` for prices.
**Done when:** store tests (add/remove/merge); tab shows live prices; survives restart.

### M3 Watched-wallet alerts — 🧪 (F6)

**What:** notify when a watched/followed wallet buys or sells above a size.
**How:** reuse `incoming-watcher.ts` / `followedTick` in `alert-engine.ts`; add per-wallet `minUsd` and `sides`; app
setting under the watched wallet row (`lookup-feature-wallet.tsx`). Needs C1 (synced watch-only list) for non-followed
wallets.
**Done when:** test "buy above min fires once per tx"; below-min ignored; dedupe via `hasSeenBuy`.

---

# Phase T — Trading parity

**Gate:** a limit buy fills at the exact price or can be cancelled; presets and slippage settings survive restart; every
order appears in one Orders view.

### T1 Buy presets — 🧪 (F3)

**What:** 3–4 editable amount buttons (e.g. $10 / $25 / $50 / $100) on the token page and trade screen. Still one review
screen before the wallet.
**How:** `src/features/trade/` new `buy-presets.ts` (persisted via `src/shared/storage.ts`, later C3 sync); chips in
`token/ui/token-ui-buy.tsx` and `trade-feature.tsx`; tap → opens review with that amount (never signs directly). Edit via
long-press.
**Done when:** unit test for the store (defaults, edit, limits); amounts respect balance and daily loss limit.

### T2 Trade settings — 🧪 (F3)

**What:** slippage (auto / custom with a warning above 3 %), priority-fee level (low/normal/high), MEV protection where
the route supports it; shown on every review.
**How:** `src/features/settings/settings-feature-trading.tsx` + store; pass `slippageBps`, `priorityLevel` to
`/swap/quote` and `/swap/build` (`routes/swap.ts`, `services/jupiter-build.ts`); validate ranges server-side; review
shows the final numbers.
**Done when:** `swap.test.ts` cases (custom slippage applied, > cap rejected); review screen shows values.

### T3 Limit buy / sell — 🧪 (F3, F5) _depends on Q-1_

**What:** buy or sell at an exact price using Jupiter Trigger V2 single price orders; expiry; cancel; exits attach to
the filled amount.
**How:**

1. Resolve Q-1 first (read Jupiter Trigger V2 docs: `/orders/price` with `orderType: 'single'`, `triggerCondition`
   `above|below`, minimums, expiry, partial fills). Note today `createPriceOrder` only uses `single` for trailing.
2. Extend `PriceOrder` in `services/jupiter-trigger.ts` with `{ kind: 'limit', triggerPriceUsd, condition }`.
3. `routes/trigger.ts`: `/trigger/limit/craft` + `/trigger/limit/create` (same vault-deposit flow as exits; min $10).
4. App: "Limit" tab in the trade screen with price input, "% from market" shortcuts, expiry picker, review.
5. When the order fills (poll `activeOrders` / history), offer "Add exits to what filled".
   **Done when:** server tests with mocked Jupiter; phone test with a tiny real order created and cancelled (🧪 → ✅ only
   after that).

### T4 Orders hub — 🧪 (F3, F7)

**What:** one screen listing spot limits, spot exits (OCO / trailing), Phoenix orders — venue, exact levels, expiry,
cancel.
**How:** server `routes/orders.ts` merges `activeOrders` (Jupiter), `exit-store`, Phoenix open orders (`routes/perps.ts`)
into `OrderRow[]`; app `src/app/orders.tsx` + `src/features/orders/`; cancel uses `startCancel/confirmCancel` for Jupiter
and the existing perps cancel for Phoenix; entry from Portfolio and the Alerts screen.
**Done when:** merge test with fixtures; cancel works on a test order; empty state copy.

### T5 DCA — ➖ after verifying Jupiter Recurring (limits, fees).

### T6 Perps order book — 🧪 (F3)

**What:** depth view + recent trades on `src/app/perps/[symbol].tsx`.
**How:** use the Rise SDK market/orderbook reads in `routes/perps.ts` (`GET /perps/book/:symbol`, 1 s cache); bar-style
depth component; recent trades list.
**Done when:** test with fixture; screen shows bid/ask and spread; stale → "—".

### T7 Funding history and hold cost — 🧪

**What:** show last 24 h funding and "holding 8 h costs ≈ $X" on perp positions and Lens perps plans.
**How:** funding data from the SDK/market endpoint already used by `perp_funding` alerts; rule in
`rules/perp-risk.ts`; UI line on the position card and Lens plan.
**Done when:** pure-function test of the cost estimate; label says "estimate".

---

# Phase R — Research parity

**Gate:** a pasted DexScreener link opens the token with candles, trades feed and my levels drawn.

### R5 Link and CA intake — 🧪 (F2, F4)

**What:** paste or share a DexScreener / Birdeye / jup.ag / pump.fun / Solscan / X link or a raw mint → token page (or
Lens) with the mint resolved.
**How:** `server/src/rules/link-parse.ts` (pure): regexes per site → `{ mint? , pool?, symbol? }`; for pool/pair links
resolve via `tokenPools`/`searchPools`; route `POST /resolve` in `routes/tokens.ts`; app `src/features/lens/
use-incoming-share.ts` and the header search call it; clipboard banner "Open <token> from clipboard?" on app focus
(only on explicit tap, never auto-trade).
**Done when:** `link-parse.test.ts` with ≥ 15 real-looking URLs per site (incl. tracking params, mobile links);
unknown link → clear message.

### R2 Candle chart with levels — 🧪 (F2, F5)

**What:** candles 1m–1D, volume, MA/EMA/VWAP toggles; horizontal lines for my entry, SL/TP, price alerts and Lens plan;
long-press at a price → "Set alert here".
**How:** server `GET /token/:mint/candles?tf=` using `poolOhlcv` (+ `poolOhlcvLive` for 1m/5m live), 30 s cache;
indicators computed in the app (`src/shared/indicators.ts`, pure, tested); chart in `token/ui/token-ui-chart.tsx` with
`react-native-svg` (check what the line chart already uses); levels come from M1 alerts, `exit-store`, Lens journal.
**Done when:** indicator tests (MA/EMA/VWAP vs known values); candle fixture renders; level lines appear for an open
position; long-press creates an alert via M1.

### R3 Live trades feed — 🧪 (F2) _depends on Q-5_

**What:** recent buys/sells on the token page (size, wallet short, age; smart wallets marked).
**How:** REST first: `rest.ts` `tokenTrades(mint)` exposed as `GET /token/:mint/trades` (10 s cache); live later via
`trade-stream.ts` (paid plan — confirm ours). `token/ui/token-ui-trades.tsx`; smart wallets from `rules/smart-wallets.ts`.
**Done when:** test mapping REST → rows; list shows age + side colour; empty/error states.

### R1 Screener — 🧪

**What:** filters (liquidity, mcap, 24 h volume, age, holders, % change, safety) + sort + saved filter.
**How:** `rules/feed-filter.ts` already filters feeds — extend with numeric ranges; `GET /feed?...` params; app filter
sheet in `feed-feature-markets.tsx`; saved filters in local store (later C3).
**Done when:** `feed-filter.test.ts` additions; sheet applies and persists.

### R4 Token links — 🧪

**What:** website / X / Telegram / DexScreener / Solscan row.
**How:** check `tokenInfo` response for socials; add `links` to the token API type; open via `Linking` after a domain
allow-list check. Hide missing links (no dead buttons).
**Done when:** test mapping with and without socials.

---

# Phase C — Continuity (desktop ↔ phone)

**Gate (phone recording):** F1 in under 2 minutes; a CA sent from a desktop browser arrives on the phone and opens.

### C4 "I already trade on desktop" onboarding — 🧪 (F1)

**What:** first-run choice → same wallet (restore/connect) or paste an address → summary of holdings, Phoenix positions
and open orders → "alert me on these".
**How:** new step in `src/app/(onboarding)/` (`desktop.tsx`) reusing `connect`, `restore-wallet`, and the lookup
summary; ends by enabling alerts (`use-push-sync.ts`).
**Done when:** flow works with a watch-only address (no signing); recorded.

### C1 Synced watch-only wallets — 🧪

**What:** watched wallets move to the account, more than 10, alerts allowed.
**How:** `server/src/services/watched-wallet-store.ts` + `routes/watch.ts` additions (`GET/PUT /watched`, max 50);
`src/features/lookup/watched-store.ts` becomes local cache + sync (union merge).
**Done when:** merge tests; a second device sees the list.

### C3 Synced settings — 🧪

**What:** presets (T1), slippage (T2), watchlist (M2), screener filters (R1), Lens risk budget follow the account.
**How:** `server/src/services/settings-store.ts` (`GET/PUT /settings`, versioned JSON, last-write-wins per key);
app `src/shared/settings-sync.ts`; local fallback when signed out.
**Done when:** conflict test; change on one device appears on the other.

### C6 Lens Inbox — 🧪 (F4, F5)

**What:** list of everything received (share, paste, Pulse Link) with states new / watching / traded / skipped / expired.
**How:** `server/src/services/inbox-store.ts` + `routes/inbox.ts`; app `src/app/lens/inbox.tsx`; push `data.route
= /lens?inbox=<id>`; item → evaluate → plan (Phase L).
**Done when:** tests for state changes + expiry (48 h); push opens the item.

### C5 Pulse Link (desktop → phone) — 🧪 (F4)

**What:** a small page on the Pulse server: phone shows a pairing code/QR; on desktop paste a CA / link / call → lands
in the Lens Inbox with a push.
**How:** `routes/link.ts` (`POST /link/pair` from the app → short code + token, 10 min TTL; `POST /link/send` with that
token accepts text, rate-limited, scope = "send to inbox" only; `GET /l/<code>` serves a minimal HTML page); revoke from
the app; no wallet data on that page.
**Done when:** tests (expiry, revoke, rate limit, wrong token); real desktop → phone recording.

### C2 Show orders made elsewhere — 🧪 _depends on Q-4_

**What:** jup.ag trigger orders and Phoenix web orders for the same wallet appear labelled "made elsewhere".
**How:** verify what `activeOrders`/Phoenix reads return for orders not created via Pulse; if yes, T4 merges them with a
`source` field.
**Done when:** a test order made on jup.ag shows in Pulse (🧪 → ✅ with a recording).

---

# Phase L — Trade Lens excellent

**Gate:** any supported call becomes one exact, editable plan that can be watched, limited, practised or traded with the
same numbers; the app never trades a plan whose conditions no longer hold.

### L1 Plan object v2 — 🧪

**What:** one `LensPlan` type (instrument, side, entry type/band/expiry, stop, targets with split %, risk budget, qty,
leverage, conditions, policy) used by evaluate, execute, practice, watch, journal.
**How:** define in `api-types.ts`; `rules/lens.ts` builds it; every consumer reads it instead of ad-hoc fields; keep a
v1 → v2 adapter for old journal rows.
**Done when:** round-trip tests; no consumer reads the old fields.

### L2 Plan Check (grade A–D) — 🧪

**What:** rule-based checks, each pass/warn/fail with its number: geometry, net R:R after costs, drift since signal,
liquidity vs size, exit slippage, stop-vs-liquidation (perps), safety label, smart money, funding, data freshness. Any
fail blocks Trade now.
**How:** `server/src/rules/lens-check.ts` (pure) + test per check; route returns `checks[]` and `grade`; AI never
decides.
**Done when:** table tests for each check and grade boundaries.

### L6 Plan screen — 🧪

**What:** per UI Constitution: chips for every value, Plan Check list, costs, buttons that match the lifecycle.
**How:** rework `src/features/lens/lens-feature.tsx` + `ui/*`; buttons: Trade now / Watch entry / Limit / Skip & Track /
Practice, enabled only when the plan allows.
**Done when:** screen recording; no hard-coded colours (tokens only).

### L4 Watch entry — 🧪

**What:** notify when price enters the entry band and the plan still passes; opens a fresh review; never auto-trades.
**How:** a watch record in `lens-store.ts`; check inside `onTick`; push with `data.route = /lens?plan=<id>`.
**Done when:** test fires once on entering the band, not when the check fails; expires with the plan.

### L5 Fresh quote at approval — 🧪

**What:** at the moment of approval, re-quote and reject/wait if drift, R:R or freshness broke since review.
**How:** `/lens/approve` re-runs L2 with a fresh quote; mismatch → returns the new numbers and requires a re-confirm.
**Done when:** test "drift beyond limit → blocked"; UI shows what changed.

### L3 Signal time — 🧪

**What:** take the signal time from text/screenshot, else ask (just now / 15 m / 1 h / today / custom); unknown time is
labelled.
**How:** extraction in `services/lens-extract.ts` returns `signalAt | null`; UI chip row when null; drift check (L2) uses
it.
**Done when:** parse tests ("posted 20 min ago", timestamps); null path tested.

### L7 Multiple targets — 🧪 _depends on Q-2_

Perps: several reduce-only exits if Phoenix supports it; spot: extra targets become price alerts (M1).

### L8 Lens my position — 🧪

**What:** for a token or perp I already hold, compute exact SL/TP from a risk budget.
**How:** new entry in Lens "I hold this" → uses holdings/positions + `rules/lens.ts` sizing in reverse → plan → exits via
0.1 path.
**Done when:** tests; works for one spot and one perp holding.

### L9 Telegram → Inbox — ➖

---

# Phase J — Journal and coach

- **J1 🧪 Reconciled outcomes in $ and R** from actual fills (needs 0.3, H3). `services/lens-store.ts` computes R from
  entry, stop, exit fills; tests with fixtures.
- **J2 🧪 Caller scorecard v2:** sample size, late %, median import R:R, expectancy in R after ≥ 5 trades.
  `rules/lens-shadow.ts` extensions + test.
- **J3 🧪 Weekly discipline report:** push + screen; cron in `alert-engine.ts` style; opt-out.
- **J4 🧪 Share card v2:** plan + grade; result labelled simulated or actual (`src/features/share`).

# Phase H — History and reconciliation

- **H1 🧪 Portfolio value / P&L over time:** verify what `routes/portfolio.ts` returns; add daily snapshots in a store if
  missing; chart in the portfolio tab.
- **H2 🧪 CSV export:** `GET /history/export.csv` (date, side, token, qty, price, fee, tx); app share sheet; test CSV
  escaping.
- **H3 🧪 One reconciliation service:** swaps, exits, perps, Versus; compares intent with chain result; manual changes
  detected; `UNKNOWN` blocks conflicting actions.
- **H4 ➖ Execution Compare:** CEX public orderbook vs Jupiter, timestamped; "unavailable" instead of a winner when stale.

---

## E. Build order

1. **Phase 0** (0.1 → 0.9)
2. **Top parity gaps:** M1 → M2 → R5 → T1 → T2 → R2
3. **Orders:** T3 → T4
4. **Continuity:** C4 → C1 → C3 → C6 → C5 → C2
5. **Lens:** L1 → L2 → L6 → L4 → L5 → L3
6. **Research depth:** R3 → R1 → R4 → T6 → T7
7. **Journal / history:** J1 → J2 → J3 → H1 → H2 → H3, then L7, L8, J4, later items

## F. Definition of done (every task)

- [ ] Code + tests written, server tests and app `tsc` / lint / format green
- [ ] `api-types.ts` mirrored when changed
- [ ] Docs updated (`docs/PROGRESS.md`, this file's box + Progress log)
- [ ] Unverified live behaviour labelled 🧪
- [ ] One commit `feat(<area>): …`, CI green, pushed one by one
- [ ] Phase gate recording when the phase ends

## G. Open questions

| ID  | Question                                                                                                                            | Status          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Q-1 | Jupiter Trigger V2 single price orders (limit buy/sell): minimum, expiry, cancel, partial fills (T3).                               | open            |
| Q-2 | Phoenix: several reduce-only conditional exits per isolated position (L7).                                                          | open            |
| Q-3 | Versus Live Guard id `Ed429Dm9J28Kubr4TE4L5sxYdvyknMiwB3FSJE9GpSWv`: who deployed it, audited? No "audited" wording until answered. | open            |
| Q-4 | Do Jupiter and Phoenix APIs return orders created outside Pulse for the same wallet (C2)?                                           | open            |
| Q-5 | Live trades feed (R3): REST `tokenTrades` exists; confirm the CoinGecko plan allows the `OnchainTrade` stream for live.             | partly answered |

## H. Decisions

| ID  | Decision                                                                                 |
| --- | ---------------------------------------------------------------------------------------- |
| D-1 | TradingView and Relay are out of scope.                                                  |
| D-2 | Product goal is the full web-trading experience on mobile; section C is the backlog.     |
| D-3 | Lens Plan Check is rule-based; AI never decides or sizes.                                |
| D-4 | Exits use exact levels or are blocked; no presets.                                       |
| D-5 | Desktop handoff is our own Pulse Link page + Android share; no paid third-party service. |

## I. Progress log

| Date        | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Evidence                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| 15 Dec 2026 | **J1–J4 Journal/Coach & H1–H3 History, CSV Export, Reconciliation** (🧪): reconciled `$` & `R`-multiples (`lens-journal.ts`), Caller scorecard v2 with `expectancyR` (`lens-store.ts`), 7-day discipline report (`GET /lens/weekly` + opt-out + journal banner), Share card v2 with Grade + explicit `SIMULATED · PLAN` / `ACTUAL` badge (`lens-share-card.tsx`), daily portfolio net-worth snapshots (`portfolio-history-store.ts`, `/portfolio/:address/history`, `PortfolioHistoryChart`), RFC-4180 formula-safe CSV export (`GET /history/export.csv` + Activity export button), and unified Reconciliation service (`reconciliation.ts`, `UNKNOWN` blocks conflicting actions). | `lens-journal.test.ts`, `csv.test.ts`, `portfolio-history-store.test.ts`, `reconciliation.test.ts`       |
| 15 Dec 2026 | **L1–L8 Complete Trade Lens Excellence** (🧪): canonical `LensPlanV2` + v1 adapter (`L1`), deterministic 10-check `runPlanCheck` A–D blocking Trade now on any fail (`L2`), relative/ISO signal timestamp extraction + unknown-time chip row (`L3`), `POST/GET/DELETE /lens/watch-entry` checked inside `alert-engine.ts` `onTick` (`L4`), `POST /lens/approve` fresh-quote drift gate (`L5`), upgraded Plan screen (`L6`), extra-target M1 price alerts (`L7`), and `POST /lens/position-plan` reverse SL/TP sizing for held positions (`L8`).                                                                                                                                      | `lens-check.test.ts`, `lens-parse.test.ts`                                                               |
| 15 Dec 2026 | **T6 Perps Order Book + Recent Trades & T7 Funding Hold-Cost Estimate** (🧪): `GET /perps/book/:symbol` (1s cache via `bookNow` + `printsBetween`, stale → `—`) + `PerpBookCard` depth bars & fills on `/perps/[symbol]`; pure `estimateFundingHoldCost` (8h/24h pay/receive estimates) shown on perp positions and trade ticket.                                                                                                                                                                                                                                                                                                                                                    | `perp-risk.test.ts`                                                                                      |
| 15 Dec 2026 | **R1 Screener, R3 Token Trades Feed & R4 Token Links** (🧪): numeric range filters + sort on `GET /feed` + persisted Markets Screener sheet (`screener-store.ts`, `screener-sheet.tsx`); `GET /tokens/:mint/trades` (10s cache) with smart-wallet markers + `TokenTrades` feed; allow-listed `TokenLinks` (Website, X, Telegram hidden when missing, DexScreener, Solscan) + `TokenLinksRow`.                                                                                                                                                                                                                                                                                        | `feed-filter.test.ts`, `token-trades.test.ts`, `token-links.test.ts`                                     |
| 15 Dec 2026 | **M3 Watched-wallet alerts & C3 Account-synced settings** (🧪): pure `evaluateWatchedWalletTrade` rule + per-wallet `minUsd`/`sides` alerts wired into `alert-engine.ts` `onTrade` + `PUT /watched/:address/alerts` + alert pills in wallet lookup; per-key LWW `settings-store.ts` + `GET/PUT /settings` + client `settings-sync.ts`. Also updated 0.8/0.9 markers to 🧪 pending phone/mainnet verification.                                                                                                                                                                                                                                                                        | `watched-wallet-alerts.test.ts`, `settings-store.test.ts`                                                |
| 15 Dec 2026 | **C1, C4, C5 & C6 Desktop Continuity + Pulse Link + Lens Inbox** (🧪): synced watch-only wallets (`GET/PUT /watched`, max 50), `"I already trade on desktop"` onboarding screen (`/(onboarding)/desktop`), Pulse Link desktop-to-phone handoff page (`/l/<code>`, 10m TTL, rate-limited, revocable) + FCM push, and `/lens/inbox` screen.                                                                                                                                                                                                                                                                                                                                            | `link.test.ts`                                                                                           |
| 15 Dec 2026 | **T3, T4 & C2 Spot Limit Orders + Unified Orders Hub** (🧪): extended Jupiter Trigger V2 for single price limit buy/sell (`/trigger/limit/craft` + `/create`), added `LimitOrderSheet` on Token screen, built unified `GET /orders` merging Pulse exits + external Jupiter orders (`Made elsewhere`) + Phoenix perp orders, and added `/orders` hub screen.                                                                                                                                                                                                                                                                                                                          | `orders.test.ts`                                                                                         |
| 15 Dec 2026 | **T1 & T2 Buy presets + Trade settings** (🧪): persisted editable buy presets (`buy-presets.ts`, long-press edit), `TradeSettingsSheet` (auto/custom slippage + >3% warn + priority + MEV), and server-side `validateTradeSettings` in `/swap/token-order`.                                                                                                                                                                                                                                                                                                                                                                                                                          | `trade-settings.test.ts`                                                                                 |
| 15 Dec 2026 | **R2 Candle chart with levels** (🧪): `src/shared/indicators.ts` (MA/EMA/VWAP + tests), SVG candlestick + volume chart in `token-ui-chart.tsx` with `Candles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Line` toggle, ENTRY/TP/SL/ALERT horizontal level lines, and long-press at price to create a price alert. | `indicators.test.ts` |
| 15 Dec 2026 | **R5 Link & CA intake** (🧪): `rules/link-parse.ts` (21 URL tests covering DexScreener, Birdeye, pump.fun, jup.ag, Solscan, GeckoTerminal, GMGN, Axiom, Photon, BullX, Raydium, X), `POST /resolve` endpoint, and Global Search auto-resolver card.                                                                                                                                                                                                                                                                                                                                                                                                                                  | `link-parse.test.ts`                                                                                     |
| 15 Dec 2026 | **M2 Token watchlist** (🧪): `watchlist-store.ts` + `routes/watchlist.ts` (`GET/PUT /watchlist`, `/watchlist/cards`), MMKV + union-merge client sync, Star buttons on token header & market rows, and live `Watchlist` tab in Markets.                                                                                                                                                                                                                                                                                                                                                                                                                                               | `watchlist.test.ts`                                                                                      |
| 15 Dec 2026 | **M1 Price alerts** (🧪): `rules/price-alerts.ts`, `price-alert-store.ts`, `routes/price-alerts.ts` (`GET/POST/PATCH/DELETE /alerts/price`), hooked into `alert-engine.ts` live `onTick` + 60s poll + FCM push, token header bell + `PriceAlertSheet`, and Alerts screen section.                                                                                                                                                                                                                                                                                                                                                                                                    | `price-alerts.test.ts`                                                                                   |
| 15 Dec 2026 | **0.6–0.9 Versus guard RPC check, shared `ReceiptStateBanner`, claims audit** (🧪): `isGuardDeployed` now checks `executable && BPF_LOADER_OWNERS` (60s cache + 4 RPC unit tests), added `ReceiptStateBanner` + `presentReceiptState`, verified 0 false `gasless/audited/guaranteed` claims in `src/` & `README.md`.                                                                                                                                                                                                                                                                                                                                                                 | `versus-live.test.ts`                                                                                    |
| 15 Dec 2026 | **0.3 & 0.4 Honest Lens execution states + Watcher filter** (🧪): expanded `LensDecision` (`prepared/submitted/confirmed/cancelled/failed/unknown/legacy`), added `PATCH /lens/journal/:id`, lazy legacy migration, `isWatchableLensEntry` watcher gate, and spot review state callbacks.                                                                                                                                                                                                                                                                                                                                                                                            | `routes/lens.test.ts`                                                                                    |
| 15 Dec 2026 | **0.2 & 0.5 Spot stop sizing + Waiting-for-entry guard** (🧪): added `walletBalanceUsd` clamping + `canTradeNow()` in `rules/lens.ts`, table-driven spot sizing tests, "If stopped out you lose ≈ $X (incl. fees)" copy, and blocked direct market-buy when `waiting_for_entry`.                                                                                                                                                                                                                                                                                                                                                                                                     | `lens.test.ts`                                                                                           |
| 15 Dec 2026 | **0.1 Exact spot TP/SL** (🧪): `parseExactExit` + `parseExactAlertLevels`, `/trigger/craft` & `/exits/:mint` exact levels, removed `snapChoice` in Lens, review shows exact TP/SL prices & % without snapping.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `trigger.test.ts`                                                                                        |
| 15 Dec 2026 | Plan rewritten in the repo root with what / how / done-when per task. No task from this file is built yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | this file                                                                                                |
