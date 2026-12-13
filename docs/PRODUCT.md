# Pulse — Product spec

> Trade Solana from your phone. Know first, exit first.

This file says **what** the app does, screen by screen, in the order a user meets it, and
every rule and number behind it. How it is built is in `ARCHITECTURE.md`. Layouts are in
`design/SCREENS.md`. Source: Rev 4.1 plan (locked 13 Dec 2026). Items marked **(D-xx)** are
choices made while writing this spec; they are logged in `PROGRESS.md` and can be tuned.

---

## 1. Who it's for

- **Main user — the daily Solana trader.** 18–30, phone-first, holds a few memecoins/alts,
  trades ~$10–500 a position, checks prices 5+ times a day, has been rugged or exited late.
  Uses Phantom, Jupiter, Pump.fun or a Telegram bot today.
- **Second user — the Indian trader.** Most active 10–11 pm IST, learns from YouTube, thinks
  in rupees, wants profit in ₹.

Pains we fix (ranked): rugs → acting late → copying late → fees → no mobile stop-loss →
not knowing real profit → same-name scam tokens → keys held by bots.

## 2. The loop

**See it** (feed + safety) → **Call or buy** (predict or one-tap buy) → **Protect it** (TP/SL
at buy time) → **Get pinged** (alert with Sell button) → **Score it** (profit, accuracy,
streak, rank) → back to the feed.

## 3. Accounts — what "login" means in Pulse

- **Your wallet is your account.** There is no email, password or username. Signing a
  free Sign-in-with-Solana (SIWS) message proves you own the wallet.
- **Sign-up = first sign-in.** If the backend has never seen the wallet, it creates the
  user row and the app shows the short setup step. Same button, same flow.
- **One account per wallet.** Switching wallets = sign out, sign in with the other wallet.
- **Session:** backend issues a Pulse session token (JWT, 30 days) after verifying the SIWS
  signature. Stored in the phone's secure storage. Expired → sign-in prompt again (one tap).
- **Profile** is derived, not typed: name = primary `.skr` domain, else short address
  (`7xQp…f3Lm`). Badge "Seeker verified" if the wallet holds a Seeker Genesis Token (checked
  on the server). Settings: display currency, daily loss limit, alert toggles.
- **Guest mode ("Look around first").** No wallet needed: feed, token screens, charts,
  safety labels, smart-wallet list, and portfolio lookup of any address (read-only). Buying,
  predicting, following and alerts ask to connect. This is the judges' no-funds path.

## 4. Screen list (IDs used across all docs)

| ID | Screen | Type |
|---|---|---|
| S0 | Splash | native + boot gate |
| S1 | Onboarding (3 slides) | first launch only |
| S2 | Connect wallet | onboarding stack |
| S3 | Sign in | onboarding stack |
| S4 | Setup (currency, notifications, loss limit) | first sign-in only |
| T1 | Discover (Trending / New / Smart money) | nav tab |
| T2 | Predict hub | stack — entry point is Q-06 |
| T3 | Smart Money | nav tab |
| T4 | Portfolio | nav tab |
| T5 | Alerts (inbox) | nav tab |
| S5 | Token + buy (chart, safety, amount, TP/SL, Review buy) | stack |
| S6 | Review receipt (calm receipt before signing) | sheet |
| S7 | Danger confirm | dialog |
| S8 | Trade result | modal |
| S9 | Sell sheet | modal |
| S10 | Exit editor (TP/SL / trailing) | modal |
| S11 | Prediction screen (one token) | stack |
| S12 | Wallet profile (followed / ranked wallet) | stack |
| S13 | (merged into T5 Alerts) | — |
| S14 | Account sheet / Settings (opened from the Wallet pill) | sheet → stack |
| S15 | Portfolio lookup (read-only, any address) | stack |
| S16 | Share card | modal |
| W1 | Home-screen widget | Android widget |
| N1–N6 | Notifications | lock screen |

Bottom nav (from the reference image): **Discover · Smart Money · Portfolio · Alerts.**
Header: "Pulse" title left, **Wallet ●** pill right (dot = accent when connected, faint in
guest mode) → account sheet (S14). Look and layout: `design/UI_CONSTITUTION.md`,
`design/DESIGN_SYSTEM.md`, `design/SCREENS.md` (reference-locked screens win over this text
on layout; this file wins on behaviour and rules).

---

## 5. First run: splash → onboarding → connect → sign in → setup

### S0 Splash
- **Shows:** Pulse logo mark (a heartbeat line) centred on the dark background, wordmark
  "Pulse" under it. No spinner unless boot takes > 1 s, then a thin progress line.
- **While visible, the app boots:**
  1. Load local state (MMKV): `onboardingDone`, cached session, currency, last feed.
  2. Restore the wallet authorisation silently (MWA cache — no wallet launch).
  3. If a session token exists: validate it with `GET /me` (timeout 1.5 s; on timeout keep
     going with the cached user and re-check later).
  4. Prefetch Feed → Trending from the backend cache.
  5. Sync server clock (`GET /time`) — needed for predictions.
- **Hide splash** when steps 1–3 finish or after 1.5 s, whichever is first. Target cold start
  < 2 s with cached data.
- **Route out:**

| State | Goes to |
|---|---|
| First launch (`onboardingDone` false) | S1 Onboarding |
| Valid session | T1 Discover |
| Wallet authorised but no/expired session | S3 Sign in |
| Onboarding done, no wallet (guest) | T1 Discover in guest mode |
| Opened from a notification action | that action's screen (§8.3), after auth check |

### S1 Onboarding — what Pulse does
Three swipeable slides, dot indicator, "Skip" top-right (jumps to slide 3).

| # | Title | One line | Visual |
|---|---|---|---|
| 1 | See it first | Live Solana feed. Every token gets a Safe / Risky / Danger check from CoinGecko data. | feed card with labels |
| 2 | Exit first | Set take-profit and stop-loss when you buy. Sell straight from the alert. | lock-screen alert with Sell buttons |
| 3 | Call the next candle | Predict 1, 5 or 10 minutes. Points only — free, nothing to buy. | UP/DOWN buttons, streak |

Slide 3 bottom:
- Primary: **Connect wallet** → S2.
- Secondary text button: **Look around first** → T1 in guest mode.
- Footer (small): "Pulse never holds your keys or funds. Not financial advice."

Set `onboardingDone = true` when the user leaves slide 3 either way.

### S2 Connect wallet
- **Shows:** heading "Connect your wallet", three short trust lines with icons:
  - "Your keys stay in your wallet. Pulse can't move funds."
  - "You approve every trade with your fingerprint."
  - "No app fee on trades."
- **Button:**
  - On a Seeker (Seeker Connect reports a certified wallet): native **Connect with Seeker**
    button (56 dp high).
  - Otherwise: **Connect wallet** → MWA wallet chooser (Phantom, Solflare, Fake Wallet…).
- **Outcomes:**
  - Success → S3 immediately.
  - User cancels in the wallet → stay on S2, no error message.
  - No wallet installed → message "No Solana wallet found. Install one, or use Look around
    first." + link to the dApp Store / Play Store.
  - Timeout / association failed → "Couldn't reach your wallet. Open it once, then try again."
- Secondary: "Look around first" (guest).

### S3 Sign in (this is also sign-up)
- **Shows:** "Sign in to Pulse", connected address (`7xQp…f3Lm`, or `.skr` once resolved),
  text: "Sign a message to prove this wallet is yours. It's free and doesn't move funds."
- **Button: Sign in** →
  1. App asks backend for a sign-in message (`POST /auth/siws/nonce`); backend creates the
     whole SIWS payload (domain, nonce, 5-min expiry, statement).
  2. Wallet shows the message; user approves (fingerprint).
  3. App sends address + signature to `POST /auth/siws/verify`.
  4. Backend verifies; creates the user if new; checks Seeker Genesis Token and `.skr` name;
     returns `{ token, user, isNew }`.
- **Outcomes:** `isNew` → S4 Setup. Existing user → T1 Discover. Cancel → stay. Expired message
  → fetch a new one automatically and ask again once.
- Small link: "Use a different wallet" → disconnect → S2.

### S4 Setup (first sign-in only, one screen, ~15 s)
1. **Hello line:** "Welcome, orca.skr" + "Seeker verified · 2× prediction points" badge if
   Genesis holder.
2. **Show money in:** `₹ Rupees` / `$ Dollars` segmented control. Default ₹ if the phone
   region is India, else $. **(D-01)**
3. **Alerts:** card "Get alerts with a Sell button when your coin drops" → **Turn on alerts**
   triggers the Android notification permission prompt. If denied: note "You can turn this
   on in Settings" — never blocks.
4. **Daily loss limit (optional):** Off / $20 / $50 / $100. "Pauses buys for the rest of the
   day if your Pulse trades lose this much." Default Off.
5. **Button: Start** → T1 Discover with a one-time hint bubble on the first card: "Tap a token
   to see why it's Safe, Risky or Danger."

---

## 6. Core screens

Every data screen: **"Data by CoinGecko"** footer + age ("updated 12 s ago"). Pull to refresh.
States every list handles: loading (skeleton cards), empty (one line + action), error ("Can't
load the feed. Pull to retry."), stale (> 5 min: banner "Data is old — reconnecting").

### T1 Discover (reference panel 1)
- **Tabs:** Trending · New · Smart money (underline tabs).
  - *Trending* = CoinGecko trending pools (Solana), deduped by base token.
  - *New* = new pools, filtered by megafilter: liquidity ≥ $10k, has trades in last 1h.
  - *Smart money* = the Smart Money content (T3): top wallets + recent smart trade. **(D-22)**
    The "tokens smart wallets bought" list (D-02) shows as the context line on Trending/New
    rows ("3 smart wallets bought").
- **Row (no card):** token icon · symbol + price · **1h change** + "1h" · safety pill
  (Safe / Risky / Danger / Unknown) with a short reason or context line under it (pick the
  first that applies): "3 smart wallets bought" · "Whale bought 40 SOL" · "Top 10 hold 58%" ·
  "Liquidity down 35%" · "Stable liquidity and volume" · chevron.
- **Tap row** → S5. Long-press → copy contract address (anti same-name scams).
- SKR appears like any token, with its own label. Guest mode: identical.

### S5 Token + buy (reference panel 2)
One screen: understand the token, then buy. Top to bottom:
1. Header: back · token icon · symbol + name · star (watchlist, local only).
2. Price (large) + change pill "+38% (1h)".
3. **Line chart** (CoinGecko OHLCV closes of the most liquid pool), range chips
   **1h · 4h · 1D · 7D · 30D** (default 1h).
4. **Stats card:** shield + label ("Safe") │ Liquidity │ Top 10 hold. Tapping it expands the
   full safety checklist: liquidity, liquidity change 1h, top-10 %, mint authority, freeze
   authority, honeypot, gt_score (shown as the score), token age; beta data marked "beta".
5. **Late meter row** (only if smart wallets bought): "ⓘ 9% above wallet entry" (§7.3 colours
   on the number; negative → "4% below wallet entry").
6. **Buy amount** chips **$10 · $20 · $50 · Max** (amounts in the user's currency when ₹ is
   set: ₹ chips with $ caption). Pay with SOL by default; USDC if the user holds more. **(D-03)**
7. **Take-profit +50% ›** and **Stop-loss −20% ›** rows (accent values). Tap → small picker
   sheet: TP +25/+50/+100%/custom/off; SL −10/−20/−30%/custom/off/**trailing** (default 15%,
   0.5–90%). Under $10 both rows show "Needs $10+" (Jupiter minimum) and are off.
8. **Pulse fee $0.00** row (ⓘ explains "Pulse adds no fee. Network and Jupiter fees are shown
   before you sign.").
9. **Review buy · $20** button. Checks run first; any failure replaces the button text with
   the reason:
   1. Fresh data (CoinGecko price < 60 s, safety < 5 min).
   2. Jupiter price within **3%** of CoinGecko.
   3. Enough SOL for fees.
   4. Daily loss limit not hit.
   5. Danger label → S7 first.
10. Below the fold, only when relevant: **Your position** (amount, value, P/L, exit status,
    **Sell** → S9, **Edit exits** → S10) and the Predict entry (Q-06).
11. "Data by CoinGecko" footer; "Not financial advice" in the ⓘ of the stats card.

### S6 Review receipt (calm receipt before the wallet opens)
- **You pay** $20.00 (0.34 SOL) and **You receive** ≈ 4,812 KITE as the two big lines.
- Quiet rows: Network fee · Jupiter fee · **Pulse fee $0.00** · Exits (TP +50% · SL −20%).
- **Details** accordion (collapsed): route, price impact, slippage, quote expiry, raw tx.
- **Confirm in wallet** → wallet sign #1 (swap) → S8. If exits are on, after the swap
  confirms the sheet shows "Step 2 of 2: set your exits" → sign #2 (Jupiter sign-in message,
  first time per 24 h) and sign #3 (vault deposit + order).
- Quote older than 20 s → re-quote before opening the wallet.

### S7 Danger confirm
Dialog: "⛔ Danger: liquidity fell 35% in the last hour" (repeats the exact reasons) +
"You could lose all of this." Buttons: **Cancel** (primary) · "Buy anyway" (secondary, red
text). Buy anyway → continues to S6 with the danger acknowledged for this buy only.

### S8 Trade result
- Pending: "Sending…" with the signature as soon as known.
- Confirmed: ✓ "Bought 4,812 KITE for $20.00", exits status, signature (tap → Solscan),
  buttons: **Done** · Share.
- Failed: reason in plain words + **Try again** (new quote). Slippage/expired quote → auto
  re-quote once.
- Exits failed after swap succeeded: "You own the tokens. Exits weren't set: <reason>." +
  **Set exits** → S10.

### S9 Sell sheet
- Chips: **25% · 50% · 100%**; receive SOL (default) or USDC.
- Same cost box and price check as buy. Sells skip the safety confirm.
- If the position has an active Jupiter exit order: note "Your TP/SL will be cancelled first"
  — the sell does cancel/withdraw then swap (extra signature). **(Q-03: confirm flow on Day 1)**
- From an alert, the sheet opens pre-filled and already quoted; one tap → wallet.

### S10 Exit editor
View, create, change or cancel TP/SL or trailing stop for a held token. Shows current price,
trigger prices in $ and %, order status from Jupiter, **Cancel exits** button. Changing =
cancel + create (2 signatures).

### T2 Predict hub (entry point = Q-06)
- Header: streak 🔥, points this week, weekly rank.
- "Your tokens" (held) and "Hot to call" (eligible trending tokens) lists → S11.
- Recent results list (won/lost/refunded).
- Leaderboard entry: "Weekly rank #212 · see top 50".

### S11 Prediction screen (one token)
- Timeframe chips **1 min · 5 min · 10 min**.
- Live candle (current forming candle) + previous few candles.
- Countdown: "Next 5-min candle starts in 0:41". Calls close 10 s before the candle opens;
  in the last 10 s the buttons show "Calls closed — next one in 4:51".
- **Momentum: buyers 64%** (share of buys in the last 5 min).
- Big buttons **UP** / **DOWN**. After calling: "You called UP on the 14:35 candle · result
  ~14:41" and buttons lock for that candle.
- Stats: accuracy for this timeframe ("61% · 84 calls"), streak, weekly rank.
- Small print: "Points only · nothing to buy · can't be cashed out".
- Bottom link: **Buy KITE instead** → S6.
- Ineligible token (low liquidity): "Not enough liquidity for fair calls" instead of buttons.

### T3 Smart Money (reference panel 3)
- Card **Top smart wallets (30-day profit)** (label "beta" — CoinGecko beta data): rank ·
  `.skr` name or short address · +$ 30-day profit · **Follow** / **Following**. Tap a name → S12
  (win rate and trade count live there, not in the row).
- Card **Recent smart trade**: "orca.skr bought ZAP · 40 SOL · 2 min ago" + pill "4% above
  entry" + **Review $20 buy** → S6 receipt for that token (late meter shown in the receipt).
- Top predictors list: only if Q-06 keeps it (not in the reference).
- "Recent smart trade" shows the newest buy by a **followed** wallet first; if the user follows
  nobody, the newest buy by any top-ranked wallet. Follow limit 10 (shown on S12 when reached).

### S12 Wallet profile
Name, Seeker badge, 30-day profit, win rate, trades, recent trades (token, buy/sell, size,
time), current top holdings. Buttons: **Follow / Unfollow**. On a recent buy: late meter +
**Review $20 buy** (→ S6 receipt, late meter shown). Warning if this wallet has sold
more than half of that position: "They've already sold 60% of this."

### T4 Portfolio (style: refs/wallet-home-portfolio-style.png)
- **Today:** big number in the user's currency (`+₹2,340`, serif hero), under it
  `+$26.40 (+6.8%) Today · all-time +$412`.
- Positions: token, P/L today, exit status chip ("TP +50% · SL −20%", "Trailing 15%",
  "No exit set").
- Nudge card when any position has no exit: "$MOSS has no stop loss — Tap to set one" → S10.
- Buttons: **Share today's card** (→ S16), "Look up another wallet" (→ S15).
- Guest: shows only "Look up a wallet" input.

### T5 Alerts (nav tab)
Last 7 days of alerts, newest first, each with its action buttons still live if the
situation is still valid (re-quoted on tap). Mark-all-read.

### S14 Account sheet / Settings (Wallet pill)
Profile (name, address copy, Seeker badge) · Currency ₹/$ · Alerts: held-token drops,
liquidity pulls, followed-wallet buys, prediction results, exits filled, morning summary
(each a toggle) · Daily loss limit · Network: Mainnet (read-only label) · About, Terms,
"Not financial advice" · **Sign out** (clears session, forgets wallet authorisation).

### S15 Portfolio lookup (read-only)
Paste any Solana address or `.skr` name → same view as T4 for that wallet, labelled
"Read-only". No trading buttons.

### S16 Share card
Image card: today's profit (₹ and $), best trade, prediction accuracy + streak, Seeker badge,
"Pulse · Data by CoinGecko". Share via Android share sheet. Option to hide amounts (show %
only). **(D-04)**

### W1 Widget (home screen)
"Pulse · today" — profit in user currency, $ under it, tokens count, best position with its
exit, streak, alert count. Tap → Portfolio. Updates when the app is opened and when a
portfolio push arrives; shows "updated 9:41".

---

## 7. Business rules

### 7.1 Safety label (computed on the server, `rules/safety.ts`)
Evaluate in this order; first match wins.

| Label | Any of these |
|---|---|
| **Danger** | honeypot flag · liquidity < $10k · liquidity down > 30% in last 1 h · top-10 wallets hold > 75% · mint authority still active |
| **Risky** | liquidity $10k–$100k · top-10 hold 50–75% · freeze authority present · gt_score < 40 · token younger than 24 h |
| **Safe** | none of the above, and all required data present |
| **Unknown** | required data missing, or data older than 5 min. **Never shown as Safe.** |

- Reason line = the first matching condition in plain words ("Top 10 hold 58%").
- Score shown next to Safe (e.g. "Safe · 82") = CoinGecko gt_score.
- "Liquidity down > 30% in 1 h" needs history: the backend keeps liquidity snapshots per
  pool; if there is no 1 h history yet, that single check is skipped (not Unknown). **(D-05)**
- Major tokens (SOL, USDC, USDT, JUP, SKR…) on an allowlist skip the authority checks
  (they are known programs/stablecoins). **(D-06)**
- The label is advice, not a promise — shown in the safety block.

### 7.2 Cost and price check
- Cost box values come from the Jupiter `/order` response + network fee estimate. Pulse adds
  no fee and no referral fee.
- Price check: `|jupiterPrice − coingeckoPrice| / coingeckoPrice ≤ 3%` else refuse:
  "Price on Jupiter is 4.1% away from CoinGecko. This usually means low liquidity or a
  fast move. Try a smaller amount or wait."

### 7.3 Late meter
`late% = (price now − wallet's average buy price) ÷ wallet's average buy price`.
Average buy price from CoinGecko wallet trades for that wallet + token (buys in the last
7 days). Shown as "9% above wallet entry" (token screen) / "4% above entry" pill (Smart Money), as in
the reference. Number colour: < 5% green · 5–20% amber · > 20% red, and above 20% the row adds
"— you'd be buying their exit". Negative = "4% below wallet entry". Plus the warning if the wallet
has sold > 50% of what it bought.

### 7.4 Alerts (server alert engine)

| # | Alert | Fires when | Buttons |
|---|---|---|---|
| N1 | Held token drop | price −15% or worse within 30 min **(D-07)** | Sell all · Sell half |
| N2 | Liquidity pull | held token's pool liquidity −30% within 1 h | Sell all · Sell half |
| N3 | Followed wallet bought | new buy ≥ $500 by a followed wallet **(D-08)** | Buy $20 · View |
| N4 | Exit filled | Jupiter TP / SL / trailing order filled | View |
| N5 | Prediction result | a call settles | Call again |
| N6 | Morning summary | 9:00 local, if user had positions overnight | Open |

- Held-token alerts need the token value ≥ $1 in the wallet. Cooldown: one alert per token per
  type per 30 min. N1 and N2 together → one combined alert ("−18% in 20 min · liquidity
  pulled 35%").
- Targets: N1/N2 delivered within 10 s of the move; N3 within 60 s of the buy.
- Text pattern: `$ORBIT −18% in 20 min` / `Liquidity pulled 35% · you hold $40`.

### 7.5 Predictions
- **Windows:** 1, 5, 10 minutes. Candles align to UTC clock boundaries (5 min: :00, :05…;
  10 min: :00, :10…).
- **What you call:** whether the **next** candle closes above its open (UP) or below (DOWN).
- **Lock:** a call for a candle is accepted only if server time ≤ candle open − 10 s. Server
  time only; the app shows the countdown from synced time.
- **One call** per user × token × timeframe × candle.
- **Eligible tokens:** pool liquidity ≥ $100k and 24 h volume ≥ $50k, label not Danger.
  **(D-09)** The pool is fixed when the call is made (token's most liquid pool).
- **Settlement:** 60 s after the candle closes, read the closed candle from CoinGecko REST.
  1 and 5 min use native candles; 10 min = two 5-min candles (open of the first, close of the
  second). close > open → UP wins; close < open → DOWN wins; equal, or no trades → **refund**
  (void, no points, streak unchanged). If CoinGecko has no candle after 10 min of retries →
  void "data unavailable".
- **Points (D-10):** correct = 10 points (× 2 for Seeker Genesis holders); wrong = 0.
- **Streak:** consecutive correct calls across all timeframes; a wrong call resets to 0;
  a void doesn't change it.
- **Accuracy:** correct ÷ (correct + wrong) per timeframe; shown after 10 calls.
- **Weekly rank:** points earned Monday 00:00 – Sunday 23:59 IST, all users ranked;
  Seeker-verified users marked. **(D-11)**
- **Top predictors:** best weekly accuracy with ≥ 20 settled calls → listed in Smart wallets.
- **Never cashable, tradable or convertible.** No purchases. (Keeps it outside India's ban on
  real-money games — not legal advice.)

### 7.6 Daily loss limit
Sum of realised losses today (IST) on trades made **through Pulse** (from our trade log).
When reached: Buy buttons show "Daily loss limit reached — buys resume at midnight". Selling
always works. Turning the limit off asks for confirmation.

### 7.7 Data freshness
REST data cached 60 s. Anything older than 5 min → safety `Unknown` and a stale banner.
Every market number shows its source and age somewhere on the screen.

### 7.8 Currency
Display currency ₹ or $. Rupee value = USD value × CoinGecko USDC→INR rate (refreshed every
5 min). Amounts the user types in ₹ are converted to USD for the trade and shown both ways.

---

## 8. Key flows (end to end)

### 8.1 Buy with exits
Discover → token → $20 chip → TP +50% / SL −20% → Review buy → receipt → **sign swap** → confirmed
(~1–3 s) → **sign Jupiter login** (first time per 24 h) → **sign deposit+order** → result:
"Bought · exits set". Exits run on Jupiter even when the app is closed.

### 8.2 Copy a wallet
N3 "orca.skr bought $ZAP · 40 SOL · Safe · 4% above entry" → Buy $20 → S6 receipt with the
late meter visible → same buy flow.

### 8.3 Sell from an alert (two taps + fingerprint)
N1 → tap **Sell half** → phone unlocks/app opens straight to S9 with 50% selected and a
fresh quote → tap **Sell** → wallet fingerprint → done. (Android needs the app in front to
open the wallet, so it is two taps, not zero.) If the quote is stale or price moved > 3%, the
sheet shows the new numbers before the user taps.

### 8.4 Make a call
Predict (Q-06 entry) → KITE → 5 min → UP (≥ 10 s before open) → candle runs → ~60 s after close push
N5 "Right! +10 · streak 7" → result in the hub.

### 8.5 Guest → account
Guest taps Buy / Predict / Follow → bottom sheet "Connect your wallet to do this" →
S2 → S3 → returns to the screen they were on with the action ready.

---

## 9. Scope

**In v1:** Solana mainnet tokens · buy, sell, TP/SL (OCO), trailing stop · follow up to 10
wallets · alerts for held tokens and followed wallets · profit in ₹ or $ (display) ·
1/5/10-min calls with points, streak, weekly rank · Seeker Connect, `.skr` names, Genesis
badge + 2× points, SKR in feed · widget, share card · daily loss limit · guest/read-only mode.

**Not in v1:** perps/leverage · automatic copy trading without a tap · chat or social feed ·
fiat on-ramp/UPI · iOS, web · real-money predictions or betting · tournaments with entry
fees · friend challenges.
