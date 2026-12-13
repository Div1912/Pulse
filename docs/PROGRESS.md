# Pulse — Progress

Update this file after every task (see `CLAUDE.md §2`). Newest log entry on top.

**Now:** P2 Spikes · **Next task:** 2.1 Jupiter swap from phone
**Deadline:** submit Tue 15 Dec 23:30 IST (hard: 16 Dec 05:29 IST)

## Phase board

| Phase | Status | Notes |
|---|---|---|
| P0 Baseline (template, MWA sign on phone, debug APK) | ✅ done | commit "verified Solana Mobile Android and MWA baseline" |
| P1 Docs | ✅ done | this folder |
| P2 Spikes | ⬜ todo | 2.1 ⬜ 2.2 ⬜ 2.3 ⬜ 2.4 ⬜ 2.5 ⬜ 2.6 ⬜ |
| P3 Backend core + feed | ⬜ todo | |
| P4 App shell (splash, onboarding, sign-in, feed, token) | 🟨 in progress | steps 1–5 done: tokens/motion/ui base, session + boot router, splash, onboarding (S1), connect (S2), sign-in (S3), setup (S4). Left: tab bar, feed (6), token (7) |
| P5 Trade (buy, sell, exits) | ⬜ todo | |
| P6 Predictions | ⬜ todo | |
| P7 Alerts + portfolio | ⬜ todo | |
| P8 Smart wallets | ⬜ todo | |
| P9 Polish + Seeker extras | ⬜ todo | |
| P10 Release + tests | ⬜ todo | |
| P11 Video, README, submit | ⬜ todo | |

Legend: ⬜ todo · 🟨 in progress · ✅ done · ✂️ cut (say which cut line)

## Spike results (fill in during P2)

| # | Question | Answer |
|---|---|---|
| 2.1 | Swap: `/order` + MWA signTransaction + `/execute` works? signature | |
| 2.2 | Trigger: JWT via signMessage ok? vault register? min size? cancel returns a tx? how to sell tokens held in vault (Q-03)? order history path | |
| 2.3 | Wallet PnL fields; how to get "today"; data delay after a trade | |
| 2.4 | Token info field names (top-10 %, mint/freeze authority, honeypot, gt_score) | |
| 2.5 | CoinGecko WS URL, auth, subscribe format, message shape | |
| 2.6 | Push action button opens app to route with params on Seeker | |

## Decisions (choices not spelled out in Rev 4.1 — change here first, then code)

| ID | Decision |
|---|---|
| D-01 | Default display currency ₹ when phone region is India, else $ |
| D-02 | Smart-money tab = tokens bought in last 6 h by ranked smart wallets, sorted by count then size |
| D-03 | Buys pay with SOL by default; USDC if the user holds more USDC than SOL value |
| D-04 | Share card can hide amounts (show % only) |
| D-05 | "Liquidity −30% in 1 h" is skipped (not Unknown) until 1 h of snapshots exist |
| D-06 | Allowlisted majors (SOL, USDC, USDT, JUP, SKR…) skip mint/freeze authority checks |
| D-07 | Held-token drop alert: −15% from the 30-min high; cooldown 30 min per token per type |
| D-08 | Followed-wallet buy alert only for buys ≥ $500 |
| D-09 | Prediction eligibility: liquidity ≥ $100k, 24 h volume ≥ $50k, not Danger |
| D-10 | Prediction points: correct 10 (×2 Genesis), wrong 0, void 0 |
| D-11 | Weekly rank week = Monday 00:00 – Sunday 23:59 IST |
| D-12 | One wallet interface: MWA (wallet-ui) everywhere; Seeker Connect button added behind it on certified devices (P9) |
| D-13 | Push via Expo Push Service (FCM underneath); Firebase project required |
| D-14 | Max $1,000 per trade in v1 (server-enforced) |
| D-15 | Candle chart drawn with react-native-svg (no chart library) |
| D-16 | Account = wallet; Pulse session JWT 30 days after SIWS; guest mode for browsing |
| D-17 | Exit orders expire after 30 days (Jupiter V2 requires `expiresAt`) |
| D-18 | Dark theme only in v1 (no light mode) |
| D-19 | Wallet: Solana Mobile Stack only (MWA + Seeker Connect); Reown AppKit not used |
| D-20 | Single accent = reference green `#61EE81`; up/Safe text uses softer `#87DB7F` |
| D-21 | Inter for all UI and numbers (tabular); Instrument Serif only for Portfolio hero, onboarding headlines, share card |
| D-22 | Navigation follows the reference: Discover · Smart Money · Portfolio · Alerts + Wallet pill; Smart money tab in Discover shows the Smart Money content |
| D-23 | Buy lives on the token screen (chips, TP/SL rows, Pulse fee, Review buy); separate buy sheet replaced by a calm review receipt |
| D-24 | Icons: lucide-react-native outline set, 24 px, 1.75 stroke |
| D-25 | Dev builds with no `EXPO_PUBLIC_API_URL`: sign-in still makes the wallet really sign, then keeps a phone-only session (`user.local`). Release builds refuse instead. Lets screens be built before the backend exists |
| D-26 | Onboarding slides 1–2 have a "Next" button (slide 3 has Connect / Look around); swipe also works |
| D-27 | Fonts load at runtime with the native splash held until ready (no flash), not via the config plugin |
| D-28 | Template wallet/settings/tools screens moved to `src/app/(dev)/` (URLs `/wallet`, `/settings`, `/tools`) so `/` is the boot gate; removed in P10 |
| D-29 | Home route is `/discover` (`(tabs)/discover.tsx`), not `(tabs)/index.tsx`, because `/` is the boot gate |
| D-30 | Returning user with no session and no wallet goes to Connect (S2); guest mode returns to Discover |

## Open questions

| ID | Question | Needed by | Default if no answer |
|---|---|---|---|
| Q-01 | Android package id (can't change after dApp Store publish) | P4 | `app.pulsetrade.seeker` |
| Q-02 | https domain for API (SIWS domain + Seeker Connect identity uri) | P3 | Railway domain `*.up.railway.app` |
| Q-03 | Selling tokens that sit in a Jupiter exit vault: cancel+withdraw then swap? | P5 | cancel exits first (extra signature), then sell |
| Q-04 | Can `/order` take a higher priority level for alert sells? | P7 | Jupiter managed default |
| Q-06 | Predict is not in the reference nav. Where does it live? (a) row "Predict next candle" on the token screen + hub from Portfolio, (b) 5th nav item, (c) a 4th tab in Discover | P4 | (a) token-screen row + streak/rank card on Portfolio |
| Q-05 | Which keys are ready: CoinGecko Analyst, Jupiter, Helius, Firebase, Railway? | P2 | — must have before 14:00 |

## Log

- **13 Dec 14:05** — Built P4 steps 1–5: shared tokens/motion/storage/api client, base UI (AppPressable,
  PrimaryButton, ChoiceChips, WalletPill, SafetyPill, PulseMark), session store + boot router,
  S1 Welcome (3 slides, parallax + animated dots), S2 Connect, S3 Sign-in, S4 Setup (₹/$, alerts
  permission, loss limit), temporary Discover landing with Sign out. Logo + icon + splash assets
  generated. New deps added to package.json (run `npm install`, then `npm run android` to rebuild the
  dev client — new native modules). Next: tab bar + Discover feed (P4 step 5/6) after backend P3.
- **13 Dec 13:35** — Added `docs/design/UI_CONSTITUTION.md` (user's UI rules verbatim + Expo RN
  mapping + conflicts settled) and reference images in `docs/design/refs/`. Rewrote
  DESIGN_SYSTEM (colours sampled from the reference, Inter/Instrument Serif, spring motion,
  components); updated SCREENS, PRODUCT, ARCHITECTURE routes, IMPLEMENTATION P4–P8 to the
  reference nav and token+buy screen (D-19…D-24, Q-06). Next: P2 spike 2.1.
- **13 Dec 13:45** — P1 done: wrote CLAUDE.md and docs/ (PRODUCT, ARCHITECTURE,
  IMPLEMENTATION, TESTING, PROGRESS, design/). Verified Jupiter Swap V2, Trigger V2 (min $10,
  JWT + vault deposit) and CoinGecko WS limits. Next: P2 spike 2.1.
- **13 Dec ~13:00** — P0 done: template scaffolded, debug APK built, MWA connect + sign verified on phone.
- D-31: in-app brand splash (src/shared/ui/brand-splash.tsx) shows 2.4s after the native splash: pulse line draws, wordmark rises, then fades into the boot target. Native splash hides immediately; app boots underneath.
- D-32: supersedes D-30: signed out and not guest → always start at onboarding (/welcome), not Connect. Native splash hides only after brand splash lays out; splash sized to window and centred, with tagline.
- **13 Dec ~14:50** — P4 step 5: frosted bottom nav (Discover · Smart Money · Portfolio · Alerts) built; Smart Money/Portfolio/Alerts are placeholders. CoinGecko key lives in backend/.env (gitignored); app never holds it. Screens are built one at a time, one commit each; push is done by the user from Windows (VM cannot push).
- D-33: safety input `is_honeypot: "unknown"` counts as no flag (only an explicit yes is Danger); the other required fields still gate Safe.
- D-34: CoinGecko key lives only in `server/.env` (gitignored); `COINGECKO_PLAN=pro|demo` picks base URL + header. Not yet verified live: this sandbox cannot reach CoinGecko, so run `npm run dev` in `server/` and open `/feed?tab=trending` once on your machine.
- D-35: Discover shows USD until the `/fx` endpoint exists (₹ preference is stored but not applied yet). Row tap is a no-op until the token screen exists.
- **13 Dec ~15:30** — P3 (partial): `server/` scaffold, `rules/safety.ts` (20 tests pass), CoinGecko REST client + cache, liquidity history, `GET /feed`. P4 step 6: Discover screen (tabs, rows, pull-to-refresh, loading/error/empty states). No DB/auth/Railway yet.
- D-36: chart ranges are 1h/4h/1d/7d/30d (minute×1, minute×5, minute×15, hour×1, hour×4 candles). The header change % is computed from the drawn candles.
- D-37: token screen's Review buy is disabled with an honest caption until the swap flow (S6) exists; TP/SL rows, contract copy and the late meter come with later steps.
- **13 Dec ~16:00** — P4 step 7: token screen (header, price + range change, line chart, stats card with expandable safety checklist, buy amount chips), `GET /tokens/:mint` and `/tokens/:mint/ohlcv`, checklist rules + tests (23 server tests pass).
- D-38: Portfolio (T4) shows wallet holdings from CoinGecko `/onchain/wallets/{address}/balances` (needs an Analyst-or-above key; dust under $0.01 hidden). Pulse positions with TP/SL and the "Today" PnL come with the trade flow. 24 h change is derived from each holding's own 24 h price change.
- **13 Dec ~16:30** — CI green on f508bfe. P4 step 8: Portfolio screen + `GET /portfolio/:address`. Local check recipe (the VM mount is slow): copy the project without node_modules to /tmp, `npm ci`, then `tsc`, `lint:check`, `format:check` there.
- D-39: swaps buy with USDC (Jupiter Swap V2 `/order` + `/execute`); wallet signs, Pulse never holds keys. Swap routes are public until auth lands (P3 step 6); they validate addresses and amounts. Jupiter key (`jup_pub_…`, sent as x-api-key) lives in `server/.env` only.
- D-40: price check refuses a swap whose price is more than 3% from CoinGecko's (rule tested). USDC is treated as $1. Network fee is not quoted by Jupiter's order, so the receipt says it is paid in SOL by the wallet rather than showing a made-up number.
- D-41: Danger label asks once more (S7) on the token screen before the receipt. TP/SL, pay-with-SOL, quote re-check <20 s rule (10 s before expiry here) and daily loss limit are still to come.
- **13 Dec ~17:30** — P5 (partial): `/swap/order`, `/swap/execute`, review receipt (S6) + result (S8) in one screen, Danger dialog (S7). 34 server tests pass. NOT yet tested with a real wallet: needs a live trade of a few dollars on the phone.
- D-42: server auth built: `/auth/siws/nonce`, `/auth/siws/verify` (real ed25519 check via wallet-standard `verifySignIn`, single-use 5-min nonce), `/me` GET/PATCH, HS256 JWT 30 days. Users live in `server/data/users.json` (gitignored) until Postgres is set up. Tested with generated keypairs (38 server tests).
- **Bug fixed 13 Dec ~17:50** — "Something went wrong" on sign-in after sign-out: once `EXPO_PUBLIC_API_URL` was set the app called `/auth/siws/*`, which the server did not have yet. Not a sign-out bug.
- **Bug fixed 13 Dec ~18:10** — "sign in details were incomplete": `@wallet-ui/react-native-kit` returns the sign-in `signature`/`signedMessage` as the UTF-8 bytes of the wallet's base64 text (it runs `TextEncoder` on the base64 string), so the signature was 88 bytes, not 64. `walletBytes()` in `features/auth/wallet-bytes.ts` turns them back into raw bytes before they go to `/auth/siws/verify`.

- D-43: Smart Money (T3) ranks wallets from CoinGecko `top_traders` (beta, Analyst plan+) of up to 10 trending tokens that pass the D-09 liquidity/volume bar. A wallet's score is its summed realized profit on those tokens (not a true 30-day figure); only net-profit wallets are listed. Cached 15 min on the server. If the plan lacks the endpoint, the app shows "couldn't load" — no made-up wallets.
- D-44: Follow works only when signed in with the backend (`/follows` GET/POST/DELETE, max 10, JSON file for now). Guests are sent to Connect. S12 wallet profile, "Recent smart trade" card (needs a wallet-trades feed) and the late meter are NOT built yet; instead a "Held by smart wallets" card shows trending tokens the ranked wallets still hold, linking to the token screen.
- **13 Dec ~19:00** — Smart Money tab + Discover "Smart money" tab done. 43 server tests pass; app tsc/lint/format clean. NOT tested live (needs CoinGecko Analyst plan for top_traders).
- D-45: Alerts (T5): server alert engine checks every 60 s the tokens (≥ $1, not SOL) in wallets that turned alerts on. N1 = price −15 % from the 30-min high (price samples are taken by the engine from CoinGecko wallet balances, so a drop is only seen after the server has watched the token), N2 = pool liquidity −30 % in 1 h (reuses liquidity-history, needs ~50 min of history first, D-05), combined into one alert, 30-min cooldown per token per type. Inbox = last 7 days, mark-all-read. Stored in `server/data/alerts.json` (gitignored with /server/data) until Postgres.
- D-46: Push goes through the Expo Push API only if the phone gives a token (needs EAS project id + Firebase/FCM in the build — Q-05). Without it, alerts still appear in the inbox; nothing is faked. Tapping a notification opens the token. Sell all / Sell half buttons, N3 (followed-wallet buys), N4–N6 and per-type toggles are NOT built yet (need the sell flow, wallet watcher, account sheet).
- **13 Dec ~19:40** — Alerts tab + engine done. 51 server tests; app tsc/lint/format clean. Not tested live.
- D-47: S9 Sell built: `POST /swap/sell-order {mint, taker, percent 25|50|75|100}` reads the wallet's exact token balance from the Solana RPC (integer math, never sells more than held), quotes token→USDC, same 3 % CoinGecko price check; execute reuses `/swap/execute`. App `/sell` reuses the receipt screen (chips 25/50/75/100, then "Sell … · confirm in wallet"). Entry points: "You hold" card on the token screen, Sell half/all pills on every alert, and notification buttons (category `held_drop`, opens the app). Sells skip the Danger confirm. Receive in SOL is NOT built (USDC only). Not tested with a real wallet.
- D-48: Smart Money "Recent smart trade" card + late meter. Server reads CoinGecko "past 24 h trades by token" (300 trades, all pools) for the tokens ranked wallets still hold, takes each ranked wallet's newest buy ≥ $100 and the wallet's volume-weighted average buy price over those 24 h; late % = (now − entry) ÷ entry, colours <5 % green, 5–20 % amber, >20 % red + "buying their exit" (rule tested). Window is 24 h, not the 7 days in PRODUCT §7.3, because that is what the endpoint returns without the range endpoint. The app shows a followed wallet's buy first. Danger tokens get "View token" instead of "Review $20 buy". Field names come from the CoinGecko docs; not tested live. Late row on the token screen, S12 wallet profile and the N3 wallet watcher are still to do.
- D-49: Portfolio positions + all-time. Every swap Jupiter confirms (`/swap/execute` success) is logged in `server/data/trades.json` (USD and token amounts from the quote, symbol from CoinGecko). `/portfolio/:address` builds **Positions** per token: profit = value now + money received from sells − money spent on buys, average entry = USD in ÷ tokens bought (rule tested). "Pulse trades all-time" is the sum. Only swaps made through Pulse count — not the rest of the wallet's history. A token traded in the last 3 min that CoinGecko's balances don't show yet is left out so it doesn't appear as −100 %. Exit-status chips (TP/SL) wait for the exits work; the "Share today's card" button comes with S16.
- D-50: S14 Account sheet (`/account`, opened by the Wallet pill on every tab; sign out moved here with a confirm). Profile + Seeker badge + address (long-press to copy, Share address — no clipboard module added to avoid a native rebuild), currency ₹/$, alert toggles (drop −15 %, liquidity −30 %; only the two alert types that exist), daily loss limit (turning it off asks first), Network/Pulse fee/about text.
- D-51: ₹ display. `GET /fx` = CoinGecko USDC→INR (`/simple/price`), cached 5 min. Applied to the Portfolio screen (total, today, all-time, positions, holdings). Token prices, buy amounts and the receipts stay in $. If the rate cannot load the screen shows $ rather than a guessed rate. Supersedes D-35 for Portfolio only.
- D-52: Daily loss limit enforced on `/swap/order` (buys only): net realised result of today's sells (IST day) from the Pulse trade log, average-cost method; reached → 403 "Daily loss limit reached. Buys resume at midnight. Selling still works." (net of wins and losses, not the sum of losing trades alone). The token-screen button does not show the reason before tapping; the receipt screen shows it.
- D-53: S15 Portfolio lookup (`/lookup`): paste any Solana address → same view as T4 (shared `PortfolioView`), labelled read-only, no trading buttons. `.skr` names are NOT resolved (no verified resolver) — the screen says so. Pulse positions and all-time are returned only to the wallet's own signed-in session (token sent with the request), never for a looked-up wallet.
- D-54: Guest gate bottom sheet ("Connect your wallet to buy, follow wallets and get alerts") opens when a guest taps Review buy or Follow. Alerts, Portfolio and the receipt keep their own connect prompts.
- D-55: Predict server (S11 backend). `GET /predict/state?mint&tf` (public; own call if signed in), `POST /predict {mint, tf, direction, candleOpen}`, `GET /predict/me`. Server picks the candle (next UTC-aligned open) and refuses stale (409), locked (< 10 s before open, 409), duplicate (409) and ineligible (422: liquidity < $100k, 24 h volume < $50k, or label Danger). Settle job every 15 s: 60 s after the close it reads the closed candle from CoinGecko minute OHLCV (1 and 5 min native; 10 min = two 5-min candles); up/down/equal → won/lost/void; no candle for 10 min → void "data unavailable". 10 points per win (20 for Seeker Genesis); streak and accuracy (shown after 10 calls) computed from settled calls. Result push (N5) only when the phone has a push token. 11 rule tests. Stored in `server/data/predictions.json`. Weekly rank / leaderboard and the hub (T2) are NOT built; the screen (S11) comes next. Not tested live.
- D-56: S11 Prediction screen (`/predict/[mint]`), entered from a "Predict the next candle" row on the token screen (Q-06 option a). 1/5/10 min chips, 1 h price line, countdown from the server's clock (offset measured when the state arrives; the server alone decides the lock), buyers % momentum, UP (accent) / DOWN (danger) buttons, own call shown once made, accuracy per timeframe after 10 calls, streak + points, "Points only" note, "Buy X instead" link. Guests get the connect sheet. Ineligible tokens show the reason instead of buttons. The hub (T2), recent results list and weekly rank are NOT built yet. Not tested live.
- **Bug fixed 13 Dec ~16:50** — Predict UP/DOWN buttons rendered as tiny pills: `AppPressable` puts `style` on an inner animated view, so `flex: 1` in `style` has no effect. Layout props (`flex`) must go in `wrapperStyle`. Same bug fixed in the token screen's Sell half / Sell all pills. Predict buttons also got arrow icons and a "Price, last hour" caption.
- D-57: Predict screen now has a real live candlestick chart. `GET /predict/candles?mint&tf` returns oldest-first candles of the chosen length from the token's most liquid pool (1 and 5 min native; 10 min = two 5-min candles merged on the clock, rule tested). Server caches these for 5 s only; the app re-reads every 5 s. Chart is drawn on a real time axis (gaps = minutes with no trades), the forming candle is shaded, the dashed slot on the right is the candle you call (shows your ▲/▼ once called), a price tag marks the last close, and a pulsing "Live · updated Ns ago" line turns amber "Delayed" after 30 s. How fresh it is depends on CoinGecko's OHLCV update speed for the plan — the age is shown so a lag is visible, not hidden.
- D-58 (cut line A, decided 13 Dec): TP/SL ship as **exit alerts**, not on-chain Jupiter Trigger orders. Reason: Trigger V2 needs a JWT sign-in plus a vault deposit signature and cannot be tested from the build sandbox; with ~2 days left an untested order flow that holds the user's tokens is a bigger risk than an honest alert. `PUT/GET/DELETE /exits`: take-profit +25/50/100/200 % and stop-loss −10/20/30/50 % measured from the price when set; the alert engine (checks every 60 s, tokens ≥ $1, alerts must be on) fires once at the target with Sell half / Sell all buttons and a push. Nothing sells by itself and the app says so. Trailing stop is not built. Can still be upgraded to real orders later if time allows. Rule tests: 86 server tests.
- D-59: T2 Predict hub built. `/predict/me` now also returns `weekPoints`, `weekRank`, `weekPlayers` (week = Monday 00:00 – Sunday 23:59 IST; ties share the better rank; no rank with 0 points). Hub shows streak, week points, rank, "Your tokens" (held, ≥ $1, not SOL), "Hot to call" (trending, not Danger, liquidity ≥ $100k: a hint only, the call screen shows the server's real verdict) and recent calls. Entry is a row at the top of Discover (Q-06 stays open). Not built: the top-50 leaderboard list and top-predictors in Smart wallets.
- D-60: S12 Wallet profile built. `GET /wallets/:address` returns the wallet's place in today's smart ranking (rank, realized profit, "in profit on X of Y tokens"), its trades in the tracked tokens over the last 24 h (CoinGecko `/tokens/{mint}/trades`, 60 s cache) with the late meter and "already sold N%" warning on buys, and its top 5 holdings (wallet balances). Each part can be missing and the screen says so. Entry: tap a wallet's name in Top smart wallets. Not shown: Seeker badge, win rate and trade count: CoinGecko gives neither, so "In profit on X of Y" stands in and nothing is invented. Wallets outside the ranking get trades and holdings but no profit figure.
- D-61: S16 Share card screen (UI first, as asked). Built from data the app already has: last-24 h move (`change24h*` from `/portfolio`), best Pulse position in profit, best call accuracy (needs 10 calls) and streak (`/predict/me`). Hide-amounts switch shows % only. The Share button sends the card as text through the Android share sheet for now. Left for the wiring stage: capture the card as an image (needs `react-native-view-shot` + `expo-sharing`, so a new native build). Seeker badge not shown (no data yet).
- D-62: Predict weekly leaderboard screen (UI first). `/predict/leaderboard` does NOT exist on the server yet: only the `PredictLeaderboard` type is in `api-types.ts`. The hub's stats card opens the screen (top 50, your own row pinned below when outside it, week dates, "Points only"). To look at it before the route exists, start the app with `EXPO_PUBLIC_UI_PREVIEW=1`: it then shows a sample board labelled "Preview data"; a normal or release build never uses it. Wiring stage: add the route (weekly totals via `weeklyStanding` logic, top 50, own entry, accuracy only after 10 calls) and delete `leaderboard-preview.ts`.
- D-63: Predict leaderboard wired. `GET /predict/leaderboard` (public; own entry via the session): this IST week's points per user, top 50, ties share the better rank, accuracy only after 10 won/lost calls, refunds count as calls, players with 0 points left out. `.skr` names are not resolved yet, so rows show short addresses. The preview fixture and `EXPO_PUBLIC_UI_PREVIEW` are removed (supersedes the fixture note in D-62).
- D-64: N3 followed-wallet alerts wired (server + Alerts tab). Each minute the engine takes everyone's follows, reads trades of the tokens the smart-money ranking tracks (60 s cache) and alerts each person once per buy (de-duplicated) when a followed wallet bought ≥ $500 in the last 10 min. Alert: "orca.skr bought $ZAP" + "$4.2k · 4% above their entry", rows with **Buy $20** (→ S6 receipt) and **View**; Danger tokens get View only, and no Buy push button. Pref "A wallet I follow buys $500 or more" in the account sheet (on by default). Limit: only tokens in the ranking are watched (CoinGecko lists trades per token, not per wallet), and `.skr` names are not resolved so unlabeled wallets show a short address. Exit/followed alerts no longer share a cooldown with drop alerts.
- D-65: Late row on the token screen (S5). A "Smart money" card shows how many top wallets still hold the token and, when a ranked wallet bought it lately, "orca.skr bought $4.2k · 2 min ago" with the late meter (same colours and "buying their exit" rule as Smart Money). It uses the smart-money data the app already loads; the card is hidden when the token is not in the ranking. The "sold N%" warning stays on the wallet profile only.
- D-66: Trailing stop added to S10, still as an **alert** (same limits as D-58). Choices 10/15/20/30 %. The engine remembers the highest price since the exits were saved (`peakPriceUsd`, updated each minute) and alerts once when the price is that far below the high. Saved exits from before this change keep working (no trailing stop, peak = price when set). It can be combined with TP and SL.
- D-67: Pay with SOL / receive SOL. The review and sell screens have a "Pay with / Receive in" switch (USDC default, SOL). Buy with SOL: the dollar amount is converted to lamports at CoinGecko's SOL price (30 s cache), the server checks the wallet keeps ≥ 0.01 SOL for fees ("Not enough SOL…"), Jupiter's order uses wrapped SOL as input, and the 3 % price check uses the dollars actually spent. Sell for SOL: output mint is wrapped SOL and the dollar value for the trade log uses the same SOL price. `SwapOrder` has `quoteAsset` and `payAmount`. Selling SOL itself is refused. Untested live (sandbox cannot reach Jupiter): needs one real $10 buy with SOL and one sell for SOL.
- D-68: N6 morning summary. From 9:00 IST (sent at the first engine tick, up to noon if the server was down) each person with alerts on gets one card per IST day: "Good morning · you hold $412" + "+3.2% in 24 h · best SYM +12% · weakest SYM −4%", only when they hold tokens worth ≥ $1 (the day is marked either way, so it is never repeated). Time zone is fixed to IST because users have no stored zone yet (D-69 candidate). Tapping opens the Portfolio tab. Toggle "Morning summary at 9:00" in the account sheet (on by default). Amounts are in USD in the push text.
- D-69: Server deploy prep. `DATA_DIR` env sets where the JSON stores live (Railway: mount a volume at `/data` and set `DATA_DIR=/data`, otherwise data is lost on every deploy). `npm run start:prod` runs without a `.env` file (platform variables), `tsx` moved to dependencies so a production install has it, `server/railway.json` sets start command, `/health` check and restart policy. Checked: the server starts with only env vars and answers `/health`. Postgres is still not used: the JSON stores are fine for one instance but not for scaling out.
- D-70: Release prep. The `(dev)` template screens redirect to Discover in a release build (`__DEV__` gate). `eas.json` has development, preview and production profiles (all APK). README rewritten for Pulse. `docs/RELEASE.md` lists the steps that need the owner's accounts: push, Railway deploy with a volume, Firebase and EAS for push, the release APK, the on-phone test list and the submission list. A scan of tracked files found no CoinGecko or Jupiter key and no private key; `.env` and `server/data` are ignored.
- D-71: Portfolio showed $0 with SOL in the wallet because CoinGecko's wallet list can leave out SOL (or be empty). `/portfolio/:address` now reads SOL from the chain (`getBalance`) and prices it with CoinGecko (`/simple/price`, 30 s cache, with its 24 h change), then merges it with CoinGecko's token list (SOL never counted twice). If CoinGecko's list fails (plan), the response still has SOL and a `note` ("only SOL is shown") that the screen shows in amber, instead of an error. Tokens that CoinGecko does not price are still not listed: no invented values.
- D-72: Supabase as the database (simple version). Supabase does not send mobile push notifications: pushes still go Expo Push → Firebase (FCM). Supabase replaces the local JSON files: with `SUPABASE_URL` + `SUPABASE_SECRET_KEY` set, the six stores are rows of one `kv` table (`server/supabase.sql`, RLS on with no policies), loaded at start-up and written back ~0.4 s after each change, flushed on SIGTERM. If Supabase is configured but unreadable, the server stops with a clear error instead of starting empty. Without the variables it uses files as before. One server instance only. Not yet run against the real project: the build sandbox cannot reach Supabase, so only a mocked test covers it. Real tables per entity (users, trades, predictions) are the next step if time allows.
- D-73: Android package id is now `com.div1912.pulse` (was the placeholder `com.anonymous.pulse`). Firebase and `google-services.json` must be registered with exactly this id. `android/` is generated and gitignored, so a local build needs `npx expo prebuild --clean --platform android` after this change. The old debug install (other id) stays on the phone as a separate app and can be uninstalled.
- D-74: `google-services.json` (Firebase project `pulse-dbd61`, package `com.div1912.pulse`) is committed and referenced by `android.googleServicesFile`. It is client config (it holds a Firebase client API key, not a service-account key). The Firebase service-account private key is never committed; it is uploaded to expo.dev as FCM credentials.
- D-75: Push goes straight to Firebase (FCM HTTP v1) from the server (`services/fcm.ts`, signs a service-account JWT with jose, no firebase-admin), replacing Expo Push for new builds. The app sends its native FCM token (`getDevicePushTokenAsync`); Expo tokens are still accepted. No EAS project id needed for push. Trade-off: with a plain FCM notification message the Android notification action buttons (Sell half, Buy $20) are not shown; tapping opens the right screen and the inbox row keeps the buttons. Tokens Firebase reports as unregistered are dropped. Not tested against the real FCM: the build sandbox cannot reach Google, so only mocked tests (including real RSA signing) cover it; the service-account key parses and the project id reads correctly.
- D-76: FCM pushes are data-only (`title`, `message`, `body` = JSON tap data, `categoryId`, `channelId`), so expo-notifications builds the notification with the category's action buttons and the tap data. Replaces the D-75 trade-off. Also fixes taps not opening the token (tap data was not in `body`).
- D-77: Seeker identity on the server. At SIWS verify the server reads the Genesis Token (`@solana-mobile/skr-genesis-token`) and primary `.skr` name (`@solana-mobile/skr-domain`) from mainnet via `SOLANA_RPC_URL`, 6 s timeout each; a failed lookup keeps the stored value. `GET /me` refreshes both in the background. 2x Predict points now apply. Badge text: "Genesis Token · 2× points". Not tested on chain from the sandbox.
- D-78: `.skr` names for other wallets: `resolveSkrNames` looks up primary names for ranked smart wallets, followed wallets and profiles (5 at a time, 6 s timeout, cached 24 h, misses 6 h, failures retried). Shown before CoinGecko's label. Leaderboard uses the name stored at sign-in.
- D-79: SKR (`SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3`, official address from solanamobile.com/skr) is pinned first on Trending from its most liquid SKR-base pool, through the same safety check, tagged "Seeker". Left out if CoinGecko has no SKR pool.
- D-80: Seeker Connect. On a phone where `walletAvailability()` is `certified`, Connect shows the native "Sign in with Seeker" button: one launch does connect + SIWS (server payload, server verify, same as MWA). `$walletKind` ('seeker' | 'mwa', in MMKV) decides who signs swaps; Sign out / Switch wallet forgets the Seeker authorization. Identity uri is https (`https://github.com/Div1912/Pulse`) as the SDK requires. Native module: needs a new dev build. Not tested on a Seeker.
