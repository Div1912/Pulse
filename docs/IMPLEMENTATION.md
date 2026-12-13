# Pulse — Implementation plan

Build order, step by step. Each step lists files, what to do, and **done when**. Do steps in
order; a step is done only when its "done when" is true on a real phone (or in tests for
pure server logic). Times are IST and follow the Rev 4.1 schedule; if a slot overruns, use
the cut lines in §4 instead of skipping verification.

Status of each step lives in `PROGRESS.md`, not here.

---

## 1. Phase overview

| Phase | Slot | Outcome |
|---|---|---|
| P0 Baseline | Sun 12:00–13:00 ✅ | Template builds, MWA connect + sign on phone |
| P1 Docs | Sun 13:00–14:00 | This folder |
| P2 Spikes (risky parts) | Sun 14:00–17:00 | Each risky API proven or cut |
| P3 Backend core + feed | Sun 17:00–21:00 | Deployed backend returns real feed with labels |
| P4 App shell: onboarding, auth, feed, token | Sun 21:00–23:59 | Splash → onboarding → sign-in → live feed on phone |
| P5 Trade: buy, sell, exits | Mon 09:00–13:00 | Mainnet buy + TP/SL + sell |
| P6 Predictions | Mon 13:00–17:00 | A 1-min call settles correctly |
| P7 Alerts + portfolio | Mon 17:00–21:00 | Alert → sell in two taps; live profit ₹/$ |
| P8 Smart wallets | Mon 21:00–23:59 | Follow alert with late % arrives |
| P9 Polish + Seeker extras | Tue 09:00–12:00 | Quality bar met |
| P10 Release + tests | Tue 12:00–15:00 | Signed APK, all must-pass tests green |
| P11 Video, README, submit | Tue 15:00–23:30 | Submitted |

---

## 2. Steps

### P2 — Spikes (prove the risky parts before building on them)
Throwaway scripts in `server/spikes/` (TypeScript, run with `tsx`) + one test screen in the
app (`src/app/dev.tsx`, removed in P10). Record every answer in `PROGRESS.md → Spike results`.

| # | Spike | Steps | Pass = |
|---|---|---|---|
| 2.1 | Jupiter swap from phone | backend script gets `/order` for $2 SOL→USDC with `taker`=phone wallet; app signs with MWA `signTransaction`; script `/execute` | mainnet signature |
| 2.2 | Jupiter Trigger OCO | auth challenge signed with MWA signMessage → JWT; vault; deposit craft $10 USDC→SOL? (or a held token); sign; create OCO; list; cancel | order visible, cancel works; answer Q-03 (how a sell works with tokens in vault) and cancel response shape |
| 2.3 | CoinGecko wallet data | call `/onchain/wallets/{a}/pnl`, `/trades`, `/balances` for 3 real active wallets + the phone wallet | fields mapped; note how "today" PnL is derived; freshness delay |
| 2.4 | CoinGecko token info fields | `/tokens/{mint}/info` for 5 tokens | exact field names for holders top-10, mint/freeze authority, honeypot, gt_score |
| 2.5 | CoinGecko WebSocket | connect, subscribe `OnchainOHLCV` 1m for one pool + `OnchainSimpleTokenPrice` for one mint | messages arrive; record URL, auth, subscribe format |
| 2.6 | Push with actions | Firebase project, `google-services.json`, expo-notifications category with Sell half button; send via Expo Push from script | button on lock screen opens app to a route with params |

**Cut decisions at 17:00** (write them in PROGRESS):
- 2.2 fails → exits become "price alert that opens a ready sell" (cut line A).
- 2.3 too slow/empty → smart wallets from top traders only; follows polled 60 s (cut line C).
- 2.5 fails → 5 s REST polling for live candles/prices (accept slower alerts, document it).
- 2.6 fails on actions → plain notification that opens the sell sheet (still 2 taps).

### P3 — Backend core + feed (Sun 17:00–21:00)
1. `server/` scaffold: `package.json` (hono, @hono/node-server, @hono/node-ws, zod, drizzle-orm,
   postgres, pino, jose, @solana/kit, @solana/wallet-standard-util, @solana-mobile/skr-domain,
   @solana-mobile/skr-genesis-token; dev: tsx, vitest, drizzle-kit, typescript), `env.ts`,
   `index.ts` with `/health`, `/time`.
2. `db/schema.ts` all tables (ARCHITECTURE §5); `npm run db:push` against Railway Postgres.
3. `services/coingecko/rest.ts` typed client + LRU cache (60 s) + liquidity snapshot buffer.
4. `rules/safety.ts` + `rules/safety.test.ts` (table-driven, every row of PRODUCT §7.1).
5. `routes/market.ts`: `/feed` (trending, new; smart = empty until P8), `/tokens/:mint`,
   `/tokens/:mint/ohlcv`, `/fx`.
6. `routes/auth.ts`: SIWS nonce/verify, JWT, SGT + `.skr` lookup; `/me`, `PATCH /me`,
   `/me/push-token`.
7. Deploy to Railway with https domain. **Done when:** `GET /feed?tab=trending` on the
   deployed URL returns ≥ 10 real tokens with labels and `updatedAt`; safety tests pass.

### P4 — App shell: splash, onboarding, sign-in, feed, token (Sun 21:00–23:59)
1. **App identity:** `app.json` — package id (Q-01), name "Pulse", dark splash bg `#0A0B0D`,
   logo assets, scheme `pulse`, plugins: `expo-notifications`, `expo-secure-store`,
   `react-native-android-widget` (P9). Rebuild dev client.
2. `src/shared/`: `tokens.ts`, `motion.ts` (SPRING, press), `format.ts` (+ tests if time),
   `storage.ts`, `time.ts`, `api/client.ts`, `api/types.ts`; fonts embedded via `expo-font`
   plugin; `src/shared/ui/` base components from DESIGN_SYSTEM (Num, Pressable, AppHeader,
   WalletPill, UnderlineTabs, TokenRow, SafetyPill, PrimaryButton, SourceFooter, BottomNav).
   Force dark theme; edge-to-edge insets.
3. `features/auth`: `use-session.ts`, `auth-sign-in.ts` (nonce → wallet signIn → verify),
   `wallet-service.ts` wrapping `useMobileWallet`.
4. Routes + screens: `index.tsx` boot router (PRODUCT S0 table), `(onboarding)/welcome`
   (3 slides), `connect`, `sign-in`, `setup`.
5. `(tabs)/_layout.tsx` with the reference nav **Discover · Smart Money · Portfolio · Alerts**
   (frosted) + header (Pulse title, Wallet pill). Placeholder screens for the other tabs.
6. `features/feed`: underline tabs, TokenRow list (FlashList), skeleton, empty/error/stale →
   `(tabs)/index.tsx`. **Match refs panel 1.**
7. `features/token`: header, line chart with 1h/4h/1D/7D/30D (react-native-svg — D-15),
   stats card with expandable safety checklist, buy section UI (chips, TP/SL rows, Pulse fee,
   Review buy — wired in P5) → `token/[mint].tsx`. **Match refs panel 2.**
8. Remove template tabs from navigation (keep files until P10).
**Done when:** fresh install → splash → 3 slides → connect (Fake Wallet + real wallet) → sign
→ setup → scroll live feed with labels → open a token with chart and safety; restart app goes
straight to feed; guest mode works.

### P5 — Trade: buy, sell, exits (Mon 09:00–13:00)
1. Server `services/jupiter/swap.ts`, `rules/cost.ts`, `rules/price-check.ts` (+ tests),
   `routes/trade.ts` (`/swap/order`, `/swap/execute`, trade log, holdings refresh, loss-limit check).
2. App `features/trade`: buy section on S5 wired to quotes, review receipt (S6), danger dialog
   (S7), result (S8), sell sheet (S9);
   `use-swap.ts` (order → sign → execute → confirm).
3. Server `services/jupiter/trigger.ts`, `routes/exits.ts`; app `features/exits`: TP/SL picker
   sheet from the S5 rows, exit editor (S10), two-step progress ("Step 2 of 2").
4. Trailing stop option.
**Done when:** on mainnet: $3 buy + sell with signatures shown; $10+ buy with OCO created and
visible in S10; cancel works; trailing stop created; >3% price gap refusal shown (force via
test flag on server).

### P6 — Predictions (Mon 13:00–17:00)
1. Server `rules/predict.ts` (candle math, lock, settle decision, points, streak) + tests.
2. `routes/predict.ts`, `jobs/predict-settle.ts`, `user_stats` updates, leaderboard query.
3. Backend WS relay `candle:<pool>:<tf>`; app `shared/ws/client.ts`.
4. App `features/predict`: hub (T2), screen (S11) with countdown from server time, buttons,
   live candle, momentum, stats; result push N5.
**Done when:** a 1-min call made on the phone settles correctly (checked against CoinGecko
candle by hand); a call after the lock is refused; void on a tie (unit test).

### P7 — Alerts + portfolio (Mon 17:00–21:00)
1. `services/coingecko/ws.ts` socket manager; `jobs/alert-engine.ts`; `services/push.ts`.
2. App: push token registration (after setup), notification categories, response handler →
   deep links; `(tabs)/alerts.tsx` (T5).
3. Server `/portfolio/:address`, `/fx`; app `features/portfolio` (T4) + lookup (S15).
**Done when:** holding a token, a real −15% move (or a server test trigger on a tiny held
token in dev — never in the video) pushes N1; **Sell half** opens S9 pre-filled → sell in two
taps; portfolio today's profit matches CoinGecko PnL; ₹ matches the rate.

### P8 — Smart wallets (Mon 21:00–23:59)
1. `jobs/smart-wallets.ts` (top traders on trending tokens → PnL 30 d → `wallet_scores`).
2. `rules/late.ts` + tests; `/late`, `/wallets/top`, `/wallets/:address`, `/follows`.
3. `jobs/wallet-watcher.ts` → N3 with late %; feed "Smart money" tab fills in.
4. App `features/wallets`: Smart Money (T3, **match refs panel 3**), profile (S12), follow,
   "Review $20 buy" → receipt with late meter.
**Done when:** following a real active wallet produces an N3 within 60 s of its buy with a
late % that matches a hand calculation.

### P9 — Polish + Seeker extras (Tue 09:00–12:00)
Widget (W1), share card (S16), Seeker Connect button (if spike/Q-02 allow), Genesis badge +
2× points visible, `.skr` names everywhere, SKR in feed, daily loss limit, morning summary
N6, exits-filled N4, empty/error states pass, haptics on buy/sell/call, attribution check.

### P10 — Release (Tue 12:00–15:00)
Remove `dev.tsx` and template `tools`/`(wallet)` routes; release keystore; `expo prebuild` +
`./gradlew assembleRelease`; secrets scan; clean install on two phones + Fake Wallet; run
every must-pass test (TESTING §2). Fix only blockers.

### P11 — Ship (Tue 15:00–23:30)
15:00–19:00 record + edit 3-min video (real trades/alerts only), screenshots.
19:00–22:00 README (judge path at top, setup, `.env.example`, "How CoinGecko API is used",
"How Solana Mobile is used", 2–4 screenshots), GitHub release with APK, repo public.
22:00–23:30 submit on Superteam Earn; keep the rest as buffer.

---

## 3. Dependency list to add (app)

`expo-notifications`, `expo-secure-store`, `expo-haptics`, `expo-sharing`,
`react-native-view-shot`, `react-native-android-widget`, `expo-localization` (default
currency), `@solana-mobile/seeker-connect-react-native` (P9, optional), `zod`.
UI Constitution stack: `@expo-google-fonts/inter`, `@expo-google-fonts/instrument-serif`,
`@shopify/flash-list`, `expo-image`, `expo-blur`, `lucide-react-native` (Reanimated,
gesture-handler, svg, safe-area are already in the template).
Install with `npx expo install` so versions match Expo 58.

## 4. Cut lines and the never-cut list

| Line | Trigger | Ship instead |
|---|---|---|
| A | Jupiter TP/SL not working by Sun 17:00 | price alerts that open a ready sell; "TP/SL coming" |
| B | Predictions late | 1 and 5 min only; drop 10 min and weekly rank |
| C | Wallet data too slow by Mon 21:00 | rank by top traders only; alert on their buys with 60 s poll |
| D | Behind at Tue 12:00 | drop widget, share card (and anything else in P9 not on never-cut) |

**Never cut:** connect + sign from a clean APK · live feed with safety labels · buy and sell ·
alerts with a Sell button · CoinGecko attribution.
