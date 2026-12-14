# Pulse Trade Lens — Import, Validate & Execute Any Trading Setup (Plan)

Status: built (phases TL-1 through TL-7). Written 14 Dec 2026.
References: cTrader (shareable trade setups) + AlphaGoat (signal validation & risk sizing), redesigned natively for Solana on-chain markets.

---

## 1. Product thesis — why this exists

Solana already has token scanners (Jupiter Magic Scan, Telegram bots, clipboard CA openers). Every one of them solves **token identification** and pushes the trader straight into a market buy. None of them validate whether the **trade plan** shared on X, Telegram, or WhatsApp is still mathematically worth taking right now.

**Normal copy trading:** blindly mirrors another wallet's trade.
**Token scanners:** extract a ticker/mint from a screenshot and open a buy button (FOMO).
**Pulse Trade Lens:** imports a complete external trading setup (`Asset + Side + Entry + Stop-Loss + Targets`), checks it against live CoinGecko + Phoenix/Jupiter market reality, prices the trader's exact risk budget, and gives four disciplined paths — **Skip & Track**, **Set Limit at Original Entry**, **Practice**, or **One-Flow Guarded Execution** — then compares the real outcome against the caller's original plan.

> Tagline fit: *"Trade Solana from your phone. Know first, exit first."*

---

## 2. What Pulse already has vs what we build

80% of the underlying execution and risk primitives already exist in this repo. Trade Lens fuses them into one workflow instead of reinventing them:

| Capability needed by Trade Lens | Existing Pulse module to reuse | New work needed |
|---|---|---|
| Live price, liquidity, OHLCV candles | `server/src/services/coingecko/*`, `routes/tokens.ts` | Candle lifecycle check since signal window |
| Token rug / honeypot / holder check | `server/src/rules/safety.ts`, `services/token-safety.ts` | Liquidity-vs-position slippage warning on SL |
| Entry drift % & colour grading | `server/src/rules/late.ts` (`latePct`, `lateTone`, `soldShare`) | Original R:R vs Current R:R degradation math |
| Smart-money cross-check | `server/src/services/smart-money.ts` | 1-line check ("smart wallets buying vs selling") |
| Perp atomic Open + TP + SL (1 signature) | `server/src/services/phoenix.ts` (`buildOpen`, `buildLimitOpen`) | Wire parsed setup directly into `OpenArgs` |
| Perp risk caps & liquidation guard | `server/src/rules/perps.ts` (`planOrder`, `stopBeforeLiquidation`) | Reverse risk-budget sizing + safe leverage cap |
| Spot buy + OCO TP/SL (or `< $10` alert) | `routes/swap.ts`, `services/jupiter-trigger.ts`, `routes/exits.ts` | Pre-fill Swap + Step-2 OCO exit from setup |
| Daily loss limit gate | `server/src/rules/loss-limit.ts` | Cap suggested risk budget to remaining daily allowance |
| Paper trading (Spot + Phoenix Perps) | `server/src/rules/practice.ts`, `services/practice-store.ts` | 1-tap "Practice this setup" with attached TP/SL |
| Counterfactual execution scoring | `rules/shadow.ts`, `rules/perp-shadow.ts` | **Shadow Plan**: Caller Plan vs Arrival vs User Action |
| Share card & image capture | `src/features/share/*`, `react-native-view-shot` | Timestamped **Pulse Lens Card** + `pulse://lens` link |

---

## 3. End-to-end user flow & upgrades

### Step 1 — Signal Import (Zero-typing entry points)
1. **Android Share Sheet (`ACTION_SEND`):** User shares text, an X/Telegram link, or a chart screenshot from Telegram / WhatsApp / X directly to **Pulse → Trade Lens**.
2. **In-App "Import Setup" Pill:** Compact pill on the `Trade` and `Perps` headers — paste text from clipboard (explicit tap, never silent clipboard snooping) or pick a screenshot from gallery.
3. **Pulse Lens Deep Link (`pulse://lens?...`):** Tapping a setup shared by another Pulse user opens Trade Lens immediately with the original timestamped entry intact.

### Step 2 — Extraction (AI extracts, deterministic rules calculate)
- **Tier 1 (Instant deterministic parser, 0 ms):** Regex + structured token/number parser handles ~80% of text signals (`SOL LONG`, `Entry: 98 - 101`, `TP1: 106 / TP2: 110`, `SL: 95`, `10x`, Base58 mint addresses, `$TICKER`, and `pulse://lens` payloads).
- **Tier 2 (Server vision/LLM fallback):** Used **only** for screenshots (including TradingView green/red Long/Short Position R:R boxes) or messy prose. Runs strictly on `server/` (`GROQ_API_KEY` in `server/.env`), outputs a Zod-validated `SetupDraft`, and **never** computes prices, R:R, or position size.
- **Editable Chips:** Every extracted value (`Asset`, `Long/Short`, `Entry`, `TP1 / TP2 / TP3` selector, `Stop-Loss`) renders as a 1-tap editable pill on the Lens screen so a misread screenshot number is fixable in one second.

### Step 3 — Reality Check & Risk Calculation (The "WOW" screen)
Pulse evaluates the draft against live market data and shows five clear truths:

1. **Setup Lifecycle Verdict (not just spot price, but candle history):**
   - `Waiting for Entry` — price has not reached the entry zone yet.
   - `In Entry Zone` — price is within the entry band and R:R is intact.
   - `Entry Has Moved (Late)` — price moved toward target; shows **Original R:R (`2.00x`) → Current R:R (`0.36x`)** and Late Meter drift (`+6.0%`).
   - `Already Played Out` — recent 1m/5m candles show TP or SL was **already touched** before the user imported the signal (prevents entering dead setups that retraced back to entry).
   - `Incomplete / Invalid Plan` — missing Stop-Loss, or broken geometry (e.g. `LONG` with `SL ≥ Entry`). In `Protect` mode, real execution stays locked until a valid SL is set.
2. **Risk-First Position Sizing (`Safe Amount`):**
   - Trader picks their **Max Loss Budget** for this trade (`$5 · $10 · $25 · Custom`, capped by their remaining daily loss limit).
   - Pulse computes exact notional size from stop distance:
     `stopDistance = |entryUsed − stopLoss| / entryUsed`
     `notionalUsd = riskBudgetUsd / stopDistance`
   - Whether stop is 2% away or 12% away, hitting SL loses at most `riskBudgetUsd` (plus shown venue fee/slippage).
3. **Liquidation-Collision Guard (Perps):**
   - If a signal says `20x` on a 5% stop (`$100 → $95`), isolated liquidation fires around `$96.20` — *before* the `$95` SL can trigger.
   - Pulse runs `stopBeforeLiquidation` (`rules/perps.ts`), flags the collision, and auto-caps leverage to the highest safe integer where `SL` sits safely inside liquidation with a buffer.
4. **On-Chain Truth Layer (Spot & Long-Tail Tokens):**
   - CoinGecko `Safe / Risky / Danger / Unknown` pill + pool liquidity vs `notionalUsd` check (warns if exiting at SL would suffer heavy AMM price impact).
   - Smart-money cross-check (`services/smart-money.ts` + `rules/late.ts`): flags when tracked profitable wallets are net-selling into a bullish call (`"2 smart wallets sold 65% in 24h"`).

### Step 4 — Four Clear User Decisions
1. **Skip & Track ("Saved by Skip"):**
   - One tap dismisses bad R:R setups *and* logs them to the Shadow watcher. When the setup later hits SL or TP, Pulse reports honestly: *"Good skip — that $106 late SOL entry hit $95 SL (saved $10)"* or *"Hit $110 TP without you."* Rewards discipline, never cherry-picks.
2. **Set Limit at Original Entry ("Don't Chase"):**
   - Appears whenever `status === 'late_drifted'` and original entry is still above SL (for longs) / below SL (for shorts).
   - On **Phoenix Perps**: places a post-only isolated limit order at the caller's original `$100` entry **with `$110` TP and `$95` SL pre-attached in one wallet signature** (`phoenix.ts → buildLimitOpen`).
   - On **Spot**: sets a live price-entry watcher alert (or Jupiter Trigger buy order when ≥ `$10`).
3. **Practice This Setup:**
   - Opens the exact sized position + TP/SL inside the user's `$1,000` `PracticeBook` (`PracticePerp` at live Phoenix mark + funding, or `PracticeLot` at real Jupiter quote). Zero wallet signature, real market prices.
4. **Trade Now (Guarded Execution):**
   - **Perp route (Phoenix — `SOL`, `BTC`, `ETH`, `JUP` & listed perp markets, or any `SHORT`):** Calm receipt → **1 wallet signature** opens the isolated market position + conditional TP + conditional SL atomically (`phoenix.ts → buildOpen`).
   - **Spot route (Jupiter — long-tail SPL tokens, `1x LONG`):** Calm receipt with 3% CoinGecko-vs-Jupiter check (`rules/price-check.ts`) and S7 Danger confirm if `Danger` → **Step 1** Swap V2 signature → **Step 2** Jupiter Trigger V2 OCO TP/SL deposit signature (for positions ≥ `$10`; under `$10`, honest live Pulse Exit Alert with lock-screen Sell buttons).

### Step 5 — 3-Way Shadow Plan & Private Caller Scorecard
- **3-Way Shadow Plan (`Lens Journal`):** Once a tracked setup resolves (hits TP, hits SL, user closes early, or expires after 48 h), Pulse compares three numbers side by side:
  1. **Caller's Paper Plan:** PnL/R:R if entered at stated `$100` entry and held to `$110` TP / `$95` SL.
  2. **Import-Time Market Plan:** PnL/R:R available at `$106` when the user actually saw the message (net of real fees).
  3. **Your Outcome:** Real trade PnL, Limit-at-Entry fill result, Practice PnL, or `$ Saved` by skipping.
  - Shows clearly whether money was made/lost due to **caller quality**, **arrival delay**, or **early panic exit**.
- **Private Caller Scorecard:** Groups imported setups by `sourceTag` (auto-detected `@handle` from X links, channel tag, or optional user chip). After ≥ 5 resolved imports from a source, shows:
  - `% setups already late at import` · `Median R:R at import` · `Resolved win rate`.
- **Reverse Viral Loop — Share Pulse Lens Card:** Any setup can be shared out as an editorial **Trade Lens Card** (₹/$ support, CoinGecko timestamped price) + `pulse://lens` deep link so friends/followers can validate live R:R in one tap.

---

## 4. Technical architecture

```
 External (X / TG / WA / Clipboard)
        │  text, screenshot, or pulse://lens link
        ▼
 App (Expo RN, Android)                       Pulse Server (Hono)                              External Venues & Data
 ──────────────────────                       ───────────────────                              ──────────────────────
 Share Intent / Paste / Image  ───────────▶  POST /lens/parse
   src/app/lens/index.tsx                      ├─ rules/lens-parse.ts (regex, 0 ms)
   src/features/lens/*                         └─ services/lens-extract.ts (vision fallback)
                                                        │ SetupDraft (Zod-validated)
 Editable Draft + Risk Budget  ───────────▶  POST /lens/evaluate
                                               ├─ rules/lens.ts (R:R, sizing, liq guard, lifecycle)
                                               ├─ services/coingecko/* (price, OHLCV, pools, info)
                                               ├─ rules/safety.ts + rules/late.ts + smart-money.ts
                                               └─ services/phoenix.ts (perp mark, tick, max lev, liq)
                                                        │ LensEvaluation (no invented numbers)
        ┌───────────────────┬───────────────────┬───────┴───────────┐
        ▼                   ▼                   ▼                   ▼
   Skip & Track        Practice Book     Limit @ Original      Market Execute
 POST /lens/journal   POST /lens/practice     Entry            ├─ Perp: /perps/open (1-sig Open+TP+SL)
        │                   │            /perps/open (limit)   └─ Spot: /swap/order → /trigger/* (OCO)
        └───────────────────┴───────────────────┴───────────────────┘
                                        │
                                        ▼
                       services/lens-watcher.ts (60 s + WS stream)
                       ├─ Resolves Skipped / Shadow Plan curves against 1m candles
                       ├─ Updates Private Caller Scorecard (services/lens-store.ts → persist.ts)
                       └─ Sends FCM outcome push ("Good skip: saved $10" / "Limit filled")
```

### 4.1 Hard rules compliance (`CLAUDE.md §4`)
1. **No secrets in the app:** `GROQ_API_KEY` (optional vision parser), `COINGECKO_API_KEY`, and `JUPITER_API_KEY` stay strictly in `server/.env`. If `GROQ_API_KEY` is unset, text/link parsing still works 100% and screenshot import returns a clear `"Screenshot reading is off on this server — paste the text or enter levels"` message.
2. **Non-custodial:** Server only returns unsigned transactions (`phoenix.ts`, `swap.ts`, `jupiter-trigger.ts`); wallet signs via Pulse Wallet / MWA / Seeker Connect.
3. **No invented numbers:** AI never invents a missing Stop-Loss, entry price, or liquidity number. Missing fields come back `null` and are shown as `— (Not provided by caller)`. Stale market data (> 5 min) downgrades safety to `Unknown` and blocks execution when quote age > 60 s.
4. **3% CoinGecko sanity check:** Reused unchanged before every spot execution.
5. **Attribution & disclaimer:** `"Data by CoinGecko"` with data age + `"Not financial advice"` rendered in the Lens screen footer and on exported Lens Share Cards.

---

## 5. Pure domain rules & math (`server/src/rules/lens.ts`)

All math lives in pure, deterministic TypeScript functions with 100% unit test coverage (`vitest`):

### 5.1 Core types
```ts
export type SetupSide = 'long' | 'short'
export type VenueKind = 'perp' | 'spot'

export interface SetupDraft {
  rawText?: string
  symbolOrMint: string          // e.g. "SOL", "WIF", or Base58 mint
  side: SetupSide
  /** Single entry or zone [low, high]. Null when caller wrote "CMP" / omitted entry. */
  entry: number | [number, number] | null
  targets: number[]             // Ascending for long, descending for short
  activeTargetIndex: number     // Default 0 (TP1); user can tap TP1 / TP2 / TP3 chip
  stopLoss: number | null
  callerLeverage: number | null
  signalTimestampMs: number | null
  sourceTag: string | null      // e.g. "@alpha_caller" or "TG: Solana Signals"
  parseConfidence: 'high' | 'medium' | 'low'
}

export type LifecycleStatus =
  | 'waiting_for_entry'
  | 'valid_entry'
  | 'late_drifted'
  | 'already_played_out'
  | 'incomplete'
```

### 5.2 Deterministic formulas
- **Reference Entry (`entryRef`):**
  - Single `e` → `e`.
  - Zone `[low, high]` → midpoint `(low + high) / 2` for original R:R; `inZone = nowPrice >= low * 0.998 && nowPrice <= high * 1.002`.
- **Geometry check (`validGeometry`):**
  - `LONG`: requires `stopLoss < entryUsed < activeTarget`.
  - `SHORT`: requires `activeTarget < entryUsed < stopLoss` (and `SHORT` always routes to `VenueKind = 'perp'`; if no Phoenix market exists for that token, Lens states `"Shorting is only available on listed Perp markets"` and offers Practice/Skip only).
- **Original vs Current Reward/Risk:**
  - `origReward = |target − entryRef|`, `origRisk = |entryRef − stopLoss|` → `originalRR = origReward / origRisk`.
  - `currReward = side === 'long' ? target − nowPrice : nowPrice − target`.
  - `currRisk = side === 'long' ? nowPrice − stopLoss : stopLoss − nowPrice`.
  - If `currReward <= 0`: target already exceeded (`0.00x`). If `currRisk <= 0`: price already beyond stop (`invalidated`). Otherwise `currentRR = currReward / currRisk`.
- **Candle Lifecycle Check (`classifyLifecycle`):**
  - Inspects 1m/5m candles `[ts, open, high, low, close]` over `[signalTimestampMs ?? now - 4h, now]`:
  - First scan chronologically for entry touch (`low <= entryHigh && high >= entryLow`).
  - Once entry was touched in a prior candle, if any subsequent candle has `high >= target` (long) or `low <= stopLoss` (long) — or inverse for short — return `'already_played_out'` with `{ hit: 'tp' | 'sl', atMs }`.
  - Else if `!entryTouchedYet` and price is on the pre-entry side (`long ? nowPrice > entryHigh : nowPrice < entryLow` for pullback setups, or breakout equivalent) → classify honestly between `'waiting_for_entry'`, `'valid_entry'` (within ±1.5% of single entry or inside zone), and `'late_drifted'` (moved > 1.5% toward TP and `currentRR < originalRR * 0.75`).
- **Risk-Budget Position Sizing (`sizeForRisk`):**
  - Inputs: `riskBudgetUsd`, `entryUsed` (`nowPrice` for market, `entryRef` for limit), `stopLoss`, `takerFeeRate`, `mode` (`protect | smart | pro`), `venueMaxLeverage`, `maintenancePct`, `remainingDailyLossUsd`.
  - `effectiveRiskUsd = Math.min(riskBudgetUsd, remainingDailyLossUsd ?? Infinity)`.
  - `unitStopLossPct = |entryUsed − stopLoss| / entryUsed`.
  - Include open + close fee drag so actual loss at SL never exceeds budget:
    `notionalUsd = effectiveRiskUsd / (unitStopLossPct + 2 * takerFeeRate)` (clamped to Pulse `D-14` / `MAX_MARGIN_USD` rules).
  - For Perps: computes highest integer leverage `safeLeverage ≤ modeCap(mode, venueMaxLeverage)` such that `stopBeforeLiquidation(side, stopLoss, liquidationPrice(side, entryUsed, safeLeverage, maintenancePct))` holds with at least a `0.5%` mark buffer. If `callerLeverage > safeLeverage`, returns `leverageWarning`.

---

## 6. API routes & storage (`server/`)

### 6.1 Endpoints (`server/src/routes/lens.ts`)
| Method & Path | Auth | Purpose |
|---|---|---|
| `POST /lens/parse` | Optional (rate-limited by IP/user) | Accepts `{ text?: string, imageBase64?: string, mimeType?: string, url?: string }`. Runs Tier-1 regex parser first; falls back to Tier-2 vision/LLM if needed. Returns `{ draft: SetupDraft, warnings: string[] }`. Image size capped at 4 MB. |
| `POST /lens/evaluate` | Optional (reads user loss limit & mode if signed in) | Accepts `{ draft: SetupDraft, riskBudgetUsd: number, venue?: 'auto' | 'perp' | 'spot' }`. Fetches live CoinGecko + Phoenix/Jupiter quotes, safety, smart-money, and recent candles. Returns deterministic `LensEvaluation`. |
| `POST /lens/journal` | Required | Records user decision `{ draft, evaluationSnapshot, decision: 'skipped' | 'practice' | 'limit' | 'executed', txSignature?: string, practiceId?: string }`. If `'practice'`, atomically opens the practice spot/perp position with TP/SL in `practice-store.ts`. |
| `GET /lens/journal` | Required | Returns `{ entries: LensJournalEntry[], callers: CallerScorecard[], summary: { skippedSavedUsd, totalImported } }`. |
| `POST /lens/share` | Optional | Creates a signed, immutable snapshot `{ id, draft, createdAt, priceAtShareUsd, creatorHandle? }` (capped TTL / max rows) and returns `{ id, deepLink: 'pulse://lens?id=...' }`. |
| `GET /lens/share/:id` | Public | Loads shared snapshot and runs live evaluation so recipient sees drift since `createdAt`. |

### 6.2 Persistence (`server/src/services/lens-store.ts`)
- Uses `readJson` / `writeJson` from `server/src/persist.ts` (`server/data/lens.json` locally → `kv` row `"lens"` in Supabase automatically, zero schema migration required for v1; optional dedicated table later).
- Retains up to 200 journal entries per user and 1,000 shared links (ring-buffered).

### 6.3 Background Watcher (`server/src/services/lens-watcher.ts`)
- Runs every 60 s (piggybacking on cached CoinGecko / Phoenix prices so it burns near-zero extra CoinGecko credits).
- Updates unresolved `LensJournalEntry` items (`open` up to 48 h):
  - Tracks whether **Caller's Paper Plan** (`entryRef → TP/SL`) filled and hit TP or SL.
  - Tracks whether **Import-Time Market Plan** (`arrivalPrice → TP/SL`) hit TP or SL.
  - Reconciles **User's Actual Action** (from `trade-store.ts`, `perp-store.ts`, `practice-store.ts`, or `skipped`).
  - Fires a single calm FCM push (`services/fcm.ts`) when a **Skipped** setup hits SL (`"Good skip on SOL: late setup hit $95 SL"`) or when a resting limit setup fills.

---

## 7. App screens & UI Constitution compliance

Follows `docs/design/UI_CONSTITUTION.md` without exception:
- **Surfaces:** `#131314` background, `#1C1C1E` elevated cards (`GlassSurface`), `#262629` interactive pills, `1px` whisper hairline borders.
- **Typography:** `Inter` for all UI; shared `<Num>` (`fontVariant: ['tabular-nums']`) for Original Entry, Current Price, Original R:R, Current R:R, Late %, Safe Size, and PnL. `Instrument Serif` used **only** on the exported Trade Lens Share Card headline.
- **Colours:** Single primary accent `#61EE81`; valid/intact R:R in `#87DB7F`; degraded R:R (`0.5x–1.0x` or 5–20% late) in amber; broken R:R (`< 0.5x`, > 20% late, liquidation collision, or `Danger` token) in red.
- **Motion:** `SPRING` (`stiffness: 380, damping: 33`) from `src/shared/motion.ts`; every editable chip and action button uses `AppPressable` (`0.98` scale + selection haptic).
- **Zero nav clutter:** No new bottom tab. Reached via:
  1. Android Share Sheet → `src/app/lens/index.tsx`
  2. `"Trade Lens"` icon/pill in `Trade` and `Perps` screen headers
  3. `"Shadow & Lens"` entry card on Portfolio / Perps Shadow screen → `src/app/lens/history.tsx`

### 7.1 `src/app/lens/index.tsx` (`LensFeatureScreen`) layout (top to bottom)
1. **Header:** Back · `"Trade Lens"` · Journal icon (`/lens/history`) · Share setup icon.
2. **Import / Parsed Bar:**
   - Empty state: Paste clipboard button · Pick screenshot button · Quick example chip (`Try SOL Long example` for judges/first-time users, clearly labelled hypothetical until edited).
   - Once parsed: Token avatar + symbol + venue pill (`Phoenix Perp` or `Spot · Jupiter`) + editable pills: `LONG/SHORT` · `Entry $100` · `TP1 $110` (with `TP2/TP3` chips if present) · `SL $95`.
3. **Verdict Hero Card (`GlassSurface`):**
   - Status headline (e.g. **"Entry has moved"** / **"Valid setup"** / **"Already played out"**).
   - 2×2 tabular comparison grid:
     - `Original entry: $100.00` │ `Current price: $106.00 (+6.0% late)`
     - `Original R:R: 2.00x` │ `Current R:R: 0.36x`
   - Visual horizontal range bar: `[SL $95] ────── [Entry $100] ────● ($106 Now) ── [TP $110]` so the trader sees poor R:R spatially in 0.5 seconds.
   - Plain-language explanation + On-chain truth row (Safety pill + Liquidity + Smart-money line, or Perp liquidation guard warning).
4. **Risk Budget & Safe Size Card:**
   - `"My max risk on this setup"` chips: **$5 · $10 · $25 · Custom** (₹ equivalents shown when display currency is ₹).
   - Output row: **Safe position: $200 notional** (`$40 margin × 5x` on Perps, or `$38 spot buy` when capped by spot 1x cash) · `Max loss at SL: −$10.00` · `Gain at TP: +$3.60 (now) vs +$20.00 (at $100)`.
5. **Action Footer (context-aware):**
   - When **Valid Entry**: Primary `Review trade` · Secondary `Practice` · Ghost `Skip & track`.
   - When **Entry Has Moved (`late_drifted`)**: Primary `Set limit at $100` (on Perps) or `Skip & track` · Secondary `Practice` · Muted text button `Review at $106 anyway`.
   - When **Incomplete (No SL)** in Protect mode: Primary `Tap SL above to unlock trade` · Secondary `Practice`.
6. **Footer:** `"Data by CoinGecko · updated Ns ago"` + `"Not financial advice"`.

---

## 8. Implementation plan — phased build order

Every step ships with unit tests, `npx tsc --noEmit`, `npm run lint:check`, and `cd server && npm test` green before moving to the next commit.

### Phase TL-1 — Pure validation, R:R, lifecycle & risk-sizing rules (`server`)
- **Files:**
  - `server/src/rules/lens.ts`
  - `server/src/rules/lens.test.ts`
- **Scope:**
  - `evaluateSetupMath`: single entry & zone `[low, high]`, multi-TP selection, Original R:R vs Current R:R, Late Meter integration (`rules/late.ts`).
  - `classifyLifecycle`: 1m/5m candle scan detecting `waiting_for_entry`, `valid_entry`, `late_drifted`, `already_played_out` (TP or SL hit in lookback), and `incomplete`.
  - `sizeForRisk`: fee-adjusted notional sizing from `riskBudgetUsd`, daily-loss-limit cap (`rules/loss-limit.ts`), and `safeLeverage` cap using `stopBeforeLiquidation` (`rules/perps.ts`).
- **Done when:** 25+ unit tests cover long/short, entry zones, late drift (`$100 → $106` yielding `2.00x → 0.36x`), already-hit TP retracements, missing SL, and `20x` liquidation collisions.

### Phase TL-2 — Deterministic text parser + optional server vision extractor (`server`)
- **Files:**
  - `server/src/rules/lens-parse.ts`
  - `server/src/rules/lens-parse.test.ts`
  - `server/src/services/lens-extract.ts`
  - `server/.env.example` (document optional `GROQ_API_KEY`)
- **Scope:**
  - `parseSignalText`: extracts ticker / Base58 mint, `LONG/SHORT/BUY/SELL`, entry / entry range, `TP / TP1..TP4 / Target`, `SL / Stop / Invalidation`, leverage (`5x`, `20x`), and `@handle` / URL source tags from common Telegram, WhatsApp, Discord, and X formats.
  - `extractFromImageOrMessyText`: server-side multimodal call (Groq `meta-llama/llama-4-scout-17b-16e-instruct` structured JSON output) for TradingView R:R box screenshots and free-form posts; graceful fallback when key is absent.
- **Done when:** Fixture suite of 20 real-world messy crypto signals (ranges, emojis, multi-TP, missing SL, CA-only vs full plan) parses accurately in `< 5 ms` for text.

### Phase TL-3 — `/lens/*` evaluation, journal & share API (`server`)
- **Files:**
  - `server/src/services/lens-store.ts`
  - `server/src/routes/lens.ts`
  - `server/src/routes/lens.test.ts`
  - `server/src/index.ts` (mount `lens` router)
- **Scope:**
  - `POST /lens/parse`, `POST /lens/evaluate`, `POST /lens/journal`, `GET /lens/journal`, `POST /lens/share`, `GET /lens/share/:id`.
  - Resolves symbol/mint against Phoenix perp markets (`services/phoenix.ts`) and CoinGecko Solana tokens (`services/coingecko/*`), attaches `SafetyCheck`, pool liquidity slippage estimate, and Smart-Money 24h net flow.
- **Done when:** Route integration tests verify Perp evaluation, Spot evaluation, Danger token flagging, Practice position creation from a setup, and `persist.ts` JSON/Supabase storage.

### Phase TL-4 — Trade Lens UI screen, Practice & Skip flows (`app`)
- **Files:**
  - `src/shared/routes.ts` (`ROUTES.lens`, `ROUTES.lensHistory`)
  - `src/app/lens/index.tsx`
  - `src/features/lens/data-access/lens-api.ts`
  - `src/features/lens/ui/lens-verdict-card.tsx`
  - `src/features/lens/ui/lens-range-bar.tsx`
  - `src/features/lens/ui/lens-edit-sheet.tsx`
  - `src/features/lens/lens-feature.tsx`
  - Header entry pills in `src/features/trade/trade-feature.tsx` and `src/features/perps/perps-feature.tsx`
- **Scope:**
  - Paste text + screenshot picker (`expo-image-picker`) + editable setup pills + live 2×2 Verdict Card + spatial `[SL — Entry — Now — TP]` bar + Risk Budget chips (`$5 / $10 / $25 / Custom`) + `Practice` & `Skip & Track` actions.
- **Done when:** Pasting `SOL LONG Entry 100 TP 110 SL 95` renders live CoinGecko/Phoenix evaluation with tabular numbers, spring transitions, ₹/$ support, and 1-tap Practice/Skip works end to end.

### Phase TL-5 — One-tap execution wiring (Phoenix Perps + Jupiter Spot) (`app` + `server`)
- **Files:**
  - `src/features/lens/use-lens-execute.ts`
  - Reuse `src/features/perps/use-perp-tx.ts` & `src/features/swap/*`
- **Scope:**
  - **Perps Market & "Set Limit at Original Entry":** Pre-fills `marginUsd`, `safeLeverage`, `takeProfit`, and `stopLoss` into Phoenix `/perps/open` (`market` or `limit` mode) → calm receipt → 1 wallet signature (`MWA` / `Seeker Connect` / `Pulse Wallet`) → logs signature to `/lens/journal`.
  - **Spot Buy + Exits:** Routes through S6 Review Receipt (3% price check, S7 Danger confirm if `Danger`) → Step 1 Jupiter Swap V2 → Step 2 Jupiter Trigger V2 OCO vault order (`≥ $10`) or Pulse Exit Alert (`< $10`).
- **Done when:** Both market execution and `"Set Limit at $100"` compile real unsigned transactions and record linked journal entries on confirmation.

### Phase TL-6 — Shadow Plan watcher, "Saved by Skip" alerts & Caller Scorecard (`server` + `app`)
- **Files:**
  - `server/src/rules/lens-shadow.ts` + `lens-shadow.test.ts`
  - `server/src/services/lens-watcher.ts` (started in `server/src/index.ts`)
  - `src/app/lens/history.tsx`
  - `src/features/lens/lens-history-feature.tsx`
- **Scope:**
  - 3-way resolution engine (`Caller Plan` vs `Import-Time Market` vs `Your Action`).
  - Honest `"Good skip"` / `"Limit filled"` FCM notifications.
  - Journal & Private Caller Scorecard screen (`FlashList` with `keyExtractor` & `getItemType`, gated at ≥ 5 resolved setups per caller).
- **Done when:** Unit tests verify all 3-way Shadow outcomes and the Journal screen renders resolved vs active setups cleanly.

### Phase TL-7 — Android Share Sheet intent, Deep Links & Shareable Lens Card (`app`)
- **Files:**
  - `app.json` (Android `intentFilters` for `ACTION_SEND` `text/plain` & `image/*` + `pulse://lens` route handling; requires `npx expo prebuild --clean --platform android` + dev client rebuild)
  - `src/features/lens/use-incoming-share.ts`
  - `src/features/lens/ui/lens-share-card.tsx`
- **Scope:**
  - Sharing any message or chart screenshot from Telegram / WhatsApp / X to **Pulse** boots straight into `/lens` with the payload pre-parsed.
  - Exporting a setup generates a crisp editorial PNG card (`react-native-view-shot`) + `pulse://lens?id=...` link via `expo-sharing`.
- **Done when:** Sharing a Telegram message and a TradingView screenshot on an Android phone / Seeker opens Pulse Trade Lens directly without copy-paste.

---

## 9. Open decisions to confirm before coding (TL-1)

| ID | Question | Recommended default |
|---|---|---|
| `TL-Q1` | Default risk budget per trade when user hasn't set one? | `$10` (or `₹500` when currency is `₹`), changeable via 1-tap chips (`$5 / $10 / $25 / Custom`). |
| `TL-Q2` | Vision model for screenshot parsing on `server/`? | Groq Llama 4 Scout (`meta-llama/llama-4-scout-17b-16e-instruct`) via REST (`fetch`, zero heavy SDK) behind `GROQ_API_KEY`; text regex works even without key. |
| `TL-Q3` | When `SOL`, `BTC`, `ETH`, or `JUP` is imported with `LONG` and *no* leverage mentioned, default venue? | Show a 1-tap `Phoenix Perp (1-tap TP/SL)` ⇄ `Spot (Jupiter)` toggle, defaulting to **Phoenix Perp `1x–3x Protect`** when TP+SL are both present (for true 1-signature atomic exits), or **Spot** if user is in Spot tab. |
| `TL-Q4` | Expiry window for tracking "Skipped" setups and Shadow Plans? | `48 hours` for intraday setups; mark `expired` with mark-to-market change if neither TP nor SL hit in 48 h. |
