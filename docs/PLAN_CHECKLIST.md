# Pulse: plan vs build checklist

Compares the code on `main` with `Pulse_Final_Plan_Rev_4.1.pdf` (13 Dec 2026). Goal: every feature exactly as the
plan describes it, nothing changed. Checked 13 Dec 2026, 18:35 IST, by reading the code. **Nothing has been tested
on a real phone against mainnet yet**, so every ✅ still needs the test in section 10.

Legend: ✅ built as planned · 🟡 built differently or only part of it · ❌ not built · 🧪 built, not yet tested live

---

## 1. Live feed with safety check (plan §04 #1, §06)

- [x] ✅ Trending tab from `trending_pools`
- [x] ✅ New tab from `new_pools`
- [x] 🧪 Smart money tab: feed cards of tokens smart wallets hold, with safety label and "3 smart wallets in · one bought $4.2k"; link to the wallets ranked by profit
- [x] 🧪 Feed through `/onchain/pools/megafilter`: Trending = 1 h trending, liquidity ≥ $10k, holders ≥ 100; New = ≤ 24 h old, liquidity ≥ $5k, holders ≥ 25. Trust score is judged by the safety label (gt_score < 40 → Risky). Falls back to the plain lists if the plan lacks megafilter
- [x] ✅ Each card: 1h move, Safe / Risky / Danger / Unknown label, one line of why
- [x] ✅ Safety rules exactly as the plan (Danger: honeypot, liq < $10k, liq −30% in 1h, top 10 > 75%, mint authority; Risky: liq $10k–100k, top 10 50–75%, freeze authority, gt_score < 40, age < 24h; Unknown when no data)
- [x] ✅ Data older than 5 min turns the label into Unknown
- [x] ✅ REST cached ~60 s
- [x] 🧪 SKR pinned first on Trending with its own safety label and a "Seeker" tag (plan §07 Seeker bonus)
- [ ] 🧪 Feed loads in under 2 s from cache (plan §10)

## 2. One-tap buy, no app fee (plan §04 #2, §07)

- [x] ✅ $10 / $20 / $50 / Max amounts
- [x] ✅ Full cost before signing: price impact, network fee, Jupiter fee, Pulse fee $0
- [x] ✅ Jupiter Swap API V2 `/order` + `/execute`, key only on the server
- [x] ✅ Refused if Jupiter and CoinGecko prices differ by more than 3%
- [x] ✅ Danger token needs a second confirm that repeats the reason
- [x] ✅ Sell (half / all) through the same flow
- [x] 🧪 Higher priority fee on every sell (Jupiter `/build` at the 75th-percentile compute-unit price, limit sized by simulation, sent through Jupiter `/submit`), shown as "Priority fee (fast sell) ≈ X SOL" before signing; falls back to a normal Jupiter order if the fast build fails
- [ ] 🧪 Real $2–5 mainnet buy and sell with signatures on screen

## 3. Take-profit and stop-loss at buy time (plan §04 #3, §07)

- [x] 🧪 Real **Jupiter Trigger API V2** orders: OCO take-profit + stop-loss, or a trailing stop (1000–3000 bps from the offered levels), held in the user's Jupiter vault and executed while Pulse is closed. Pulse alerts stay as the free fallback (and for positions under $10)
- [x] 🧪 Jupiter Trigger V2: JWT sign-in (wallet signs Jupiter's challenge once; access/refresh tokens kept on the phone), vault register, deposit craft → wallet signs → create order, shown on the exits screen and portfolio, cancel = withdrawal the wallet signs
- [x] 🧪 TP/SL or trailing stop chosen **inside the buy screen** (default TP +50% · SL −20%, button "Buy $20 · TP/SL on"), set right after the buy lands
- [x] 🧪 Second wallet signature after the buy creates the Jupiter order ("Create Jupiter order · sign in wallet", with a plain-words summary before signing)
- [x] ✅ Exits screen lists and cancels exits (S10)
- [x] 🧪 Portfolio nudge "$X has no stop loss · Tap to set one"

## 4. Smart wallets with a late meter (plan §04 #4, §06)

- [x] ✅ Wallets ranked from CoinGecko `top_traders` (labelled beta)
- [x] 🧪 Ranked by **real 30-day profit**: 25 candidate wallets from `top_traders` on trending tokens, each re-ranked by realized profit over the last 30 days from its own trades (`/onchain/networks/solana/wallets/{address}/trades`, `from`/`to` = 30 days, sales counted only against buys inside the window); falls back to top-traders profit if wallet trades are unavailable
- [x] 🧪 Wallet profiles (followed wallets too) show all-time profit from `/onchain/wallets/{address}/pnl`
- [x] ✅ Wallet profile (S12) with trades
- [x] ✅ Follow up to 10 wallets
- [x] ✅ Late meter: (price now − their avg buy) ÷ their buy; green < 5%, amber 5–20%, red > 20%
- [x] ✅ Followed-wallet buy alert with late %
- [x] 🧪 Followed-wallet trades polled every 30 s on their own timer (trades cached 25 s), plus live over `OnchainTrade` on the pools smart wallets trade — inside the plan's 30–60 s, alert within 60 s (real delay still to measure on the phone, see §10)
- [x] 🧪 Warning when the copied wallet has already sold more than half its position: on the recent smart trade card, the wallet profile and in followed-buy alerts / pushes (plan §08)
- [x] 🧪 Top 5 predictors of the week listed in Smart wallets with accuracy, points and a Follow button (plan §04 #7)
- [x] 🧪 `.skr` names shown for smart and followed wallets, wallet profiles, followed-buy alerts and the Predict leaderboard (resolved on the server, cached a day)
- [ ] 🧪 Late meter matches a hand calculation for three real wallet buys

## 5. Alerts with action buttons (plan §04 #5, §07, §08)

- [x] ✅ Held-token drop alert and liquidity-pull alert in the Alerts inbox, with Sell half / Sell all
- [x] ✅ Followed-wallet buy alert with Buy $20 / View in the inbox
- [x] ✅ Push straight through Firebase FCM (D-75)
- [x] 🧪 **Lock-screen action buttons** (Sell all / Sell half, Buy $20) on the notification itself: FCM data-only messages, so expo-notifications builds the notification with its category and tap data (13 Dec)
- [x] 🧪 Held-token price / liquidity alerts from the CoinGecko **WebSocket** `OnchainSimpleTokenPrice` (live price + most-liquid-pool reserve), checked the moment a tick arrives; 60 s REST poll kept as the backup (plan §08)
- [x] 🧪 `OnchainTrade` WebSocket on held tokens' pools and the pools smart wallets trade (≤ 100): whale sell / whale buy alerts on held tokens (one trade ≥ $10k and ≥ 2% of pool liquidity, "$KITE whale sold $25k · 5% of the pool · you hold $40", Sell half / Sell all), and followed-wallet buys alerted the moment they land (the 60 s poll skips buys already alerted live)
- [x] 🧪 CoinGecko WebSocket client on the server (`wss://stream.coingecko.com/v1`, up to 100 tokens, reconnect with backoff; paid plan only)
- [x] 🧪 Credit usage watched with CoinGecko `/key` every 15 min (paid plan): logged, shown on `/health` (plan and % used only), and at ≥ 95% of the month the live WebSocket streams pause (REST polls continue) and resume when there is room
- [ ] 🧪 Held-token alert arrives within 10 s; followed-wallet buy within 60 s; Sell half opens a ready sell (fingerprint)

## 6. Live profit, widget, share card (plan §04 #6, §05)

- [x] ✅ Holdings with USD value from CoinGecko balances, SOL read from chain
- [x] ✅ Profit shown in rupees or dollars (`/simple/price` usd-coin → inr)
- [x] ✅ Read-only portfolio for any wallet address
- [x] ✅ Morning summary push ("you made ₹X overnight")
- [x] 🧪 All-time profit (total and realized) and per-token profit from CoinGecko **wallet PnL**; today = 24 h change of the holdings (PnL has no daily window). Pulse trades all-time still shown
- [x] 🧪 Each holding shows its exit ("TP +50% · SL −20%", "Trailing stop 15%", "No exit set") on your own portfolio
- [x] 🧪 **Home-screen widget** "Pulse · today live" (`react-native-android-widget`): today's profit in your currency, "+$X across N tokens", biggest mover with its exit, streak, unread alerts; tap opens Pulse
- [x] 🧪 Share card shared as a **PNG image** (react-native-view-shot + expo-sharing), text as a fallback
- [x] 🧪 Profit on the **lock screen**: the same widget is allowed on the lock screen (`home_screen|keyguard`), where Android supports it (Android 16 QPR2 and later)
- [ ] 🧪 Today's profit matches CoinGecko wallet PnL; rupee value matches the CoinGecko rate

## 7. Predict: 1, 5 or 10 minutes (plan §04 #7)

- [x] ✅ Up / down on the next 1 / 5 / 10-minute candle, any token in the feed
- [x] ✅ Lock 10 s before the candle opens, server time, one call per token per window
- [x] ✅ Only healthy-liquidity tokens (≥ $100k liquidity, ≥ $50k volume, not Danger)
- [x] ✅ Settled from CoinGecko closed candles; tie or no trades refunds
- [x] ✅ 10 min built from two 5-min candles
- [x] ✅ Result by push, points, streak, accuracy, weekly rank (IST week), leaderboard
- [x] ✅ Points only, never cashable; "Buy $X instead"; Momentum (buyers %)
- [x] 🧪 Genesis Token holders get 2x points: server checks the Genesis Token on chain at sign-in (and refreshes on app open)
- [x] 🧪 Weekly rank (Seeker): leaderboard defaults to Seeker owners (wallets with a Genesis Token or `.skr` name, checked on chain), "All players" tab for everyone; Predict hub and call screen show "Weekly rank (Seeker) #N" for Seeker owners
- [x] ✅🧪 Live candles from the `OnchainOHLCV` WebSocket (1m, 5m) on the prediction screen; pool streamed while viewed, dropped after 3 idle min; REST history + backup; settlement stays on REST
- [ ] 🧪 20 calls on 1 and 5 min match the candles by hand; late calls refused; no-trade candle refunds

---

## Seeker bonus (plan §01, §07)

- [x] 🧪 **Seeker Connect**: "Sign in with Seeker" button (`@solana-mobile/seeker-connect-react-native`) on a Seeker, one wallet launch for connect + sign-in; swaps then sign through Seeker Connect. Other phones keep the normal Connect wallet
- [x] 🧪 `.skr` name resolved on the server at sign-in and shown on the trader card
- [x] 🧪 `.skr` names shown for followed wallets (see §4)
- [x] 🧪 Genesis Token checked at sign-in on the server, "Genesis Token · 2× points" badge on the trader card, 2x points
- [x] 🧪 SKR in the feed with its own safety label
- [ ] ❌ dApp Store-ready release (signing, listing assets)

## Safety and trust (plan §08)

- [x] ✅ Server holds no wallet keys; every trade signed on the phone
- [x] ✅ CoinGecko, Jupiter keys only on the server
- [x] ✅ Optional daily loss limit that pauses buys (IST day)
- [x] ✅ "Not financial advice" and "Data by CoinGecko" on data screens
- [ ] 🧪 Secrets scan of the release APK: `npm run scan:apk -- path/to/app-release.apk` (key patterns + the exact values from `server/.env`, exits 1 on a hit; self-tested on a fake APK). **Run it on the real release APK**

## Extra: test without real money (not in the plan, added 13 Dec)

- [x] 🧪 Practice mode (Account → Practice mode): $1,000 practice book on the server; buy and sell quotes come from Jupiter's real mainnet route (no taker, nothing signed) and pass the same 3 % CoinGecko price check; positions valued at CoinGecko prices; practice trades never reach the real trade log, loss limit or leaderboards. Banner on Discover and Portfolio, "Practice ·" on the review and result screens, reset button. Server route tests with mocked Jupiter/CoinGecko
- [x] 🧪 Watch-only: Look up any wallet, "Watch" saves it, saved wallets reopen with one tap (no wallet or sign-in needed)
- Devnet/testnet switch: not built on purpose. CoinGecko data and Jupiter swaps exist only on mainnet, so a devnet Pulse would show empty screens

## Extra: new layout (not in the plan, added 13 Dec at the owner's request, see UI_CONSTITUTION D-24)

- [x] 🧪 Welcome: four swipe pages, each with its own looping animation drawn in code (tokens with safety labels, a price line reaching take-profit, candles with a "?" candle, a shield), thin progress bars on top, one fixed footer
- [x] 🧪 Floating rounded bottom bar: Home · Markets · Trade · Portfolio · Alerts; header with the account pill (opens the drawer) and Predict / Look up / Alerts icons; left drawer with Manage, Practice mode, Notifications, Predict, Smart money, Look up
- [x] 🧪 Home: balance and 1D move from the portfolio, quick tiles, Practice-mode nudge, Receive (shares your address), Holdings/Trending card
- [x] 🧪 Markets: Trending / New / Smart money table (price and 1 h move, safety label, context line)
- [x] 🧪 Trade: Buy or Sell with a token picker (feed list, paste an address, or your own tokens) and an amount keypad with MAX / 75% / 50% / CLEAR; Review opens the same real-quote review screen (Practice mode fills the practice book)
- [x] 🧪 Portfolio: holdings and positions in rounded group cards
- Left out on purpose (Pulse has no such feature): perps, stocks, commodities, card, scan and pay, send, seed phrase. They can be added later

## Extra: pay and send (not in the plan, added 14 Dec at the owner's request)

- [x] 🧪 Pulse ID: pick `name@pulse` in setup (like a UPI ID), change it in Account; old names held for their owner for 30 days; Pulse and partner names reserved; header and drawer show it
- [x] 🧪 Send: to `name@pulse` or an address, SOL or any held token; the server builds the transfer (creates the receiver's token account when needed), the wallet signs, the server sends and waits for confirmation. Receipt shows the full address in groups, network fee, first-time warning, and a look-alike (address-poisoning) warning that needs a second confirm. Off in Practice mode (real money)
- [x] 🧪 Scan & Pay: camera scanner (and paste) for Solana Pay transfer requests (amount, token, reference, label, memo), plain addresses and Pulse IDs; references and memo go into the transfer as the Solana Pay spec says. Transaction requests (`solana:https://…`) are refused with a clear message
- [x] 🧪 Receive: your QR (Solana Pay request, with an optional amount in USDC or SOL) labelled with your Pulse ID, share and copy
- [x] 🧪 History: Pulse swaps, sends, payments and receipts with names and amounts, plus the wallet's other recent transactions (signature, time, success), grouped by day, each opens Solscan
- Needs a new build with `npx expo prebuild --clean` (expo-camera added) and a real-phone test of a small send and a Solana Pay QR

## Extra: Shadow Swap and perps (not in the plan, added 14 Dec at the owner's request)

- [x] 🧪 Shadow Swap: after each real Pulse swap the server estimates the same trade as a limit order 0.3% better (a possible fill only if a CoinGecko 1-minute candle trades strictly through it within 15 min; otherwise priced with a Jupiter quote at 15 min) and as two halves 5 min apart (Jupiter quotes). The screen labels these as estimates, never confirmed fills. Screen at /shadow; advice only after 20 scored trades. Practice trades are never shadowed.
- [x] 🧪 Perps on Phoenix (Rise SDK 0.16.0): markets with mark, 24h change, funding and max leverage; account opening without a referral code (wallet signs as fee payer, Phoenix co-signs as onboarder); add and withdraw USDC; isolated market orders with take-profit and stop-loss in the same transaction; close and sweep; History entries.
- [x] 🧪 Phoenix transaction safety: market orders carry a tick price limit on both sides (buy rounds up, sell rounds down) with minimum fill = full size; collateral in quote lots via the SDK's usdToQuoteLots; funding fraction = Phoenix funding amount per unit / mark; before the wallet signs, the server checks the required signers and simulates over RPC; fills reconciled by signature from Phoenix trade history, deposits and withdrawals by the change in free collateral, registration by trader state.
- [x] 🧪 Perps Shadow Trade (plan pages 4–7): records Phoenix's L2 book (top 40 levels, rejected if mid is >2% off mark) at arrival and at 30 s, market trades in between, and the mark at 1 and 5 min. Scores actual cost vs arrival mid with fees, and immediate, maker-first (only trades strictly through its price count; partial fills; rest crosses the 30 s book) and split (half now, half at 30 s) counterfactuals. 1- and 5-minute markouts; methods compared after the 5-minute move. Missing data is reported per method. Advice after 20 verified real trades: median saving and 90% bootstrap range, advised only when the range's low end is above zero. Screen at /perps/shadow.
- [x] 🧪 Modes: Protect (isolated, up to 3x, stop-loss required, market only, fee budget blocks, funding alert 0.5%/day of margin), Smart (up to 10x, post-only limit allowed, budget warns, alert 1%/day), Pro (venue cap, limit allowed, budget shown, alert 2%/day). Fee budgets $5/$10/$25/$50 a month (IST). Funding alerts checked every 30 min, once per position per day, as an in-app alert and push. Above 5x the app asks twice. Stop-loss past the estimated liquidation price is refused. Daily loss limit also pauses new positions. Open limit orders can be cancelled.
- [x] 🧪 Risk-first perps orders: the person sets the planned loss at the stop, the stop distance and an optional target; the server works out size (rounded down to Phoenix's size step), margin and the lowest leverage that fits free collateral, with Phoenix entry and exit fees, net reward:risk, and an estimated liquidation price that must be beyond the stop. Exits are rounded to the price step (stop away from entry, target toward it). Shown as estimates, never as a guaranteed maximum loss. POST /perps/risk/preview (no tx), then the same POST /perps/open/build and the same Phoenix build as Manual orders, so Protect/Smart/Pro caps, fee budgets, collateral, daily loss limit and the liquidation check apply unchanged; Practice uses the same sizing on practice cash. Before signing, the app asks the server whether the entry moved more than a tenth of the stop distance (or a limit price changed) and, if so, rebuilds and shows the order again. The Manual margin and leverage form is kept and the two share side, mode, stop and target. Not tested against Phoenix or on a phone.
- [x] 🧪 Practice perps: paper positions at Phoenix's live mark with its taker fee; liquidation from Phoenix's maintenance factor; Phoenix funding charged for each settled interval (reduces margin and moves liquidation; hours with no rate are flagged); stop-loss, take-profit and liquidation settle on each read.
- [x] 🧪 Perps price chart on each market page (touch to read price and time; 1h, 4h, 1D, 7D, 30D) from Phoenix candles via GET /perps/candles. Timeframe strings (1m, 5m, 15m, 1h) and the candle time unit (seconds or ms, both handled) are assumed from the SDK types, not seen live.
- [ ] ❌ Not tested against Phoenix at all: the build sandbox cannot reach perp-api.phoenix.trade. All of the above is verified only by unit and engine tests on recorded-shape fixtures. To check on a phone with a small amount: registration co-sign, deposit units, order-book size units (checked at runtime against mark), the fee unit in trade history (accepted only within 5x of the expected fee, otherwise left blank), transaction size with TP/SL included.
- [ ] ⛔ Blocked: cross-venue comparison (plan's comparison against other perp venues). Not built, on purpose: it would need a second execution venue, which the owner ruled out for now. Shadow Trade compares methods on Phoenix only.
- [ ] ❌ Phoenix availability in India and the legal question in the plan doc are still open.

## Architecture (plan §08 stack)

- [x] ✅ Expo React Native app, Hono TypeScript backend
- [x] 🧪 Database: Postgres (Supabase) tables `follows`, `push_tokens`, `alerts`, `alert_state` for push tokens, follows and alert state (changed rows upserted, removed rows deleted; old `kv` rows moved over on first start); users, exits, trades and predictions stay in `kv`. Tables created in the Pulse Supabase project (13 Dec); the server moves the old kv rows on its next start
- [ ] ❌ Backend deployed on Railway or Render (now runs on the laptop over LAN `http://`)
- [ ] 🟡 RPC: code ready for Helius (`HELIUS_API_KEY` → Helius mainnet URL) or QuickNode (`SOLANA_RPC_URL`), provider logged at start-up without the key. **Still on the public endpoint until you put a Helius/QuickNode key in `server/.env`** (your account)
- [x] ✅ Firebase Cloud Messaging for push

## Screens (plan §05)

- [x] ✅ 1 Live feed · 2 Token + buy (chart, safety, late meter, amounts) · 3 Follow wallets · 4 Live profit · Predict
- [x] 🧪 Token + buy: TP/SL choice and "Buy $20 · TP/SL on" on the buy review screen (see §3)
- [x] 🧪 Portfolio: per-holding exits and "no stop loss" nudge (see §6)
- [x] 🧪 Lock screen with action buttons (see §5)
- [x] 🧪 Widget (see §6)
- [x] 🧪 Feed card line (§05 mock-up): Safe cards show the strongest real signal — "3 smart wallets in", "Whale bought 40 SOL" (biggest ≥ $5k buy in the last hour, from CoinGecko token trades), "Volume up 4x" (1 h volume vs 24 h hourly average), else buys/sells; Risky/Danger/Unknown show the reason ("Top 10 hold 58%")
- [x] 🧪 Smart wallets row (§05): "71% win · 212 trades" from the same 30-day trades; wallet profile shows 30-day profit, win rate and trades
- [x] 🧪 Smart buy card (§05): "Copy $20" (opens the $20 buy review) and "Alert me" (follows the wallet so its next buy alerts; shows "Alerts on ✓"); a Danger token shows "View (Danger)" instead of Copy
- [x] 🧪 Predict call screen (§05): "Weekly rank (Seeker)" row and "Candles by CoinGecko"; streak shown top right
- [x] 🧪 Widget (§05): "Open" button on the widget (whole widget also opens Pulse), "Profit data by CoinGecko"; default size 4×3 so every line fits

## Tests (plan §10)

- [ ] 🧪 Feed · Buy and sell · TP/SL · Alerts · Late meter · Profit · Predict · Mobile (clean APK, Fake Wallet + Seeker, cancel in wallet, offline mid-trade, notifications denied) · Release
- [ ] 🧪 Quality bar: cold start < 2 s, buy confirmed < 3 s after signing, held-token alerts < 10 s, zero known bugs

## Submission kit (plan §09, §11)

- [ ] ❌ Signed release APK (needs an `https` server first)
- [ ] ❌ GitHub release with the APK, repo public
- [ ] 🟡 README: 2-minute judge path at the top, "How CoinGecko API is used" (every endpoint and WebSocket), "How Solana Mobile is used", setup and `.env.example` done. **Still needs 2–4 real screenshots** from the phone (placeholder section is there)
- [ ] ❌ 3-minute demo video (real alerts and real trades only)
- [ ] ❌ Submit on Superteam Earn

---

## Known limits to fix or keep in mind

- Pulse is mainnet only: a devnet wallet shows $0 by design. Use Practice mode to test trades without real money.
- MetaMask does not connect (not an MWA wallet). Use Phantom, Solflare or Seed Vault.
- Supabase and Firebase have only been tested with mocks from the build sandbox.
- Perps mode caps (3x, 10x) and the $5–$5,000 margin range are Pulse's own picks; change them in server/src/rules/perps.ts.
- Keys pasted in chat (CoinGecko, Supabase secret + DB password + service role, Firebase service account) must be rotated.

## Extra: onboarding flow (14 Dec)

- [x] 🧪 Onboarding order: Welcome → Sign up or sign in (Google) → wallet step → required username → setup → Home. Google tells Pulse if the person is new or returning: a saved Pulse wallet goes to Restore (passphrase), a known external wallet goes to Connect that wallet (a different wallet is refused), a new account chooses Create wallet or Connect existing wallet. Signing in happens on the wallet screen itself, with no separate sign-in page. The wallet and the Google account are linked on the server after the first sign-in.
- [x] 🧪 Required username: after sign-in an account without a Pulse ID goes to /username (no skip), then first-time setup, then Home. The same gate runs at app start and on the tab screens, so it cannot be bypassed. Setup no longer has a username section.
- [ ] ⛔ Not built: importing a recovery phrase from another wallet. Pulse does not accept seed phrases from other wallets; "import" means connecting a wallet that already exists, or restoring a Pulse wallet from its own Google backup.

## Extra: Pulse wallet and Google login (14 Dec)

- [x] 🧪 Server: GET /auth/google/start, POST /auth/google/session, PUT /wallet-backup, POST /wallet-backup/fetch. Supabase tokens are verified (signature, issuer, audience, expiry, Google provider); 8 new tests. Needs the Supabase and Google setup in docs/SETUP_GOOGLE_LOGIN.md.
- [x] 🧪 In-app wallet: 12-word phrase (BIP-39), key at m/44'/501'/0'/0' (the same address Phantom and Solflare derive; checked against the known test phrase), kept in the phone's secure storage, never sent to the server. Signs swaps, sends and perps on the phone and signs in with Solana locally. Signing out keeps the wallet on the phone.
- [x] 🧪 Create wallet: shows the 12 words once, asks for two of them, then optional Google backup. The backup is encrypted on the phone with the person's passphrase (scrypt + XChaCha20-Poly1305) before it is uploaded, so the server cannot read it.
- [x] 🧪 Restore on a new phone: Continue with Google, passphrase, wallet is back and signed in. A different wallet never silently replaces a saved one.
- [ ] ⛔ Not built: an on-chain smart-contract wallet (Anchor program, multisig or social recovery). It needs a Rust toolchain, a deploy and an audit; the in-app wallet above ships first.
- [ ] ⏳ Not tested on a phone yet: the new onboarding order, Google round trip through the browser and the pulse://auth-callback return, restore on a second phone, signing a real swap with the Pulse wallet. No screen-capture block on the phrase screen yet.

## Extra: Versus Sandbox and Atomic Spread Guard (15 Dec)

- [x] 🧪 Spread Guard program (`programs/spread-guard`): one `execute_pair` instruction places both Phoenix legs by typed CPI and checks exact lots, signed position deltas, flat-after-close, per-leg worst price, executed price-ratio bound and entry dollar-gap cap; any failure reverts both legs. Replay blocked by a receipt PDA. 11 unit tests. Local VM only, not audited, not deployed.
- [x] 🧪 Sandbox harness (`sandbox/phoenix-harness`): real deployed Phoenix programs (hash-locked) + the Guard in LiteSVM behind a loopback API; 11 acceptance tests pass (success, second leg fails, Guard rejects, 17 tamper cases, signers, duplicate intent, isolation). Evidence in `sandbox/evidence/`.
- [x] 🧪 Demo-only server relay `/versus/sandbox/*` (off unless `VERSUS_SANDBOX_ENABLED=true`, fails closed with 503); 8 tests.
- [x] 🧪 Versus screen (Perps → Versus) in internal demo builds only, with the TEST FUNDS · LOCAL VM banner, one demo approval and a receipt viewer. Not run on a phone yet.
- [ ] ⏳ Not done: Seeker device run and recording; mainnet capability spike; audit; Versus Live (stays off). See docs/VERSUS.md.
