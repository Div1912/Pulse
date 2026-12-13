# Pulse

**Trade Solana from your phone. Know first, exit first.**

Pulse is a native Android app for the Solana Seeker, built for the CoinGecko × Superteam India "Long Tail" hackathon.
It helps a small trader see whether a long-tail token is safe, buy it with one tap with the exits already set, follow
wallets that really make money, and get out in time when things go wrong. All market data comes from CoinGecko.

## 2-minute judge path

1. Install the APK (GitHub release) and tap **Connect**: Seeker ("Sign in with Seeker"), Fake Wallet or any Mobile
   Wallet Adapter wallet (Phantom, Solflare). Sign in.
2. Scroll the **live feed**: real Solana tokens with Safe / Risky / Danger / Unknown labels from CoinGecko data. No
   funds needed.
3. Open **Predict**, make a **1-minute call** on any token and get the result by push a minute later. No funds needed.
4. Open **Smart wallets** and follow one; open **Portfolio → Look up any wallet** to see real profit read-only.
5. Optional, with $2 of SOL: buy a Safe token with **TP/SL on**, then sell it. Signatures are shown on screen.

## Screenshots

<!-- 2–4 screenshots from a real phone: feed, token + buy, smart wallets, portfolio / widget -->

## What it does

| Feature                     | What the trader gets                                                                                                                                                         |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Live feed with safety check | Trending, New and Smart-money tabs; 1 h move, a safety label and one line of why ("3 smart wallets in", "Whale bought 40 SOL", "Top 10 hold 58%"); SKR pinned with its label |
| One-tap buy, no app fee     | $10 / $20 / $50 / Max, full cost before signing (price impact, network fee, Jupiter fee, Pulse fee $0); refused if Jupiter and CoinGecko prices differ by more than 3 %      |
| Take-profit and stop-loss   | TP/SL or a trailing stop chosen in the buy screen, created as a real Jupiter Trigger V2 order (OCO or trailing) that runs while the app is closed                            |
| Smart wallets + late meter  | Wallets ranked by real 30-day profit ("71% win · 212 trades"), follow up to 10, "you'd be 4% late" before every copy, warning when the wallet already sold half              |
| Alerts with action buttons  | "−18% in 20 min, liquidity pulled", whale sells, followed-wallet buys; Sell half / Sell all and Buy $20 right on the lock-screen notification                                |
| Live profit, widget, share  | Today's profit in ₹ or $, all-time profit from CoinGecko wallet PnL, a home / lock-screen widget, a share card image                                                         |
| Predict 1, 5 or 10 minutes  | Up or down on the next candle of any healthy token; points, streak, accuracy and a weekly Seeker rank. Points only, never cashable                                           |

## How CoinGecko API is used

Without CoinGecko, Pulse has no feed, no safety check, no smart wallets, no profit and no alerts. The key lives only on
the Pulse server; the app never sees it. "Data by CoinGecko" is shown on every data screen.

| CoinGecko source (network `solana`)                          | What Pulse uses it for                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `/onchain/networks/{network}/trending_pools`, `/new_pools`   | Trending and New tabs (fallback when megafilter is not in the plan)                                    |
| `/onchain/pools/megafilter`                                  | Filtering the feed by liquidity, age and holders                                                       |
| `/onchain/networks/{network}/tokens/{address}/pools`         | Liquidity, volume, price change and buy/sell counts for the safety check; the pool used for each token |
| `/onchain/networks/{network}/tokens/{address}/info`          | gt_score, holders and top-10 share, mint and freeze authority, honeypot flag                           |
| `/onchain/networks/{network}/pools/{pool}/ohlcv/{timeframe}` | Token chart; settling every prediction from the closed candle                                          |
| `/onchain/networks/{network}/tokens/{address}/top_traders`   | Finding wallets with real profit (beta)                                                                |
| `/onchain/networks/{network}/wallets/{address}/trades`       | 30-day profit, win rate and trade count that rank smart wallets                                        |
| `/onchain/networks/{network}/tokens/{address}/trades`        | New buys by followed wallets, their entry for the late meter, whale buys on feed cards                 |
| `/onchain/wallets/{address}/pnl`                             | Real profit for followed wallets and for the trader's own wallet                                       |
| `/onchain/wallets/{address}/balances`                        | The trader's holdings with USD values                                                                  |
| `/simple/price?ids=usd-coin&vs_currencies=inr`, `ids=solana` | Profit in rupees; SOL value                                                                            |
| WebSocket `OnchainSimpleTokenPrice`                          | Live price and liquidity for held tokens: drop and liquidity-pull alerts within seconds                |
| WebSocket `OnchainTrade`                                     | Live trades on held pools (whale sells / buys) and followed-wallet buys the moment they land           |
| WebSocket `OnchainOHLCV` (1m, 5m)                            | Live candles on the prediction screen                                                                  |
| `/key`                                                       | Credit usage watched every 15 min; live streams pause near the monthly limit                           |

Rules that keep the data honest: REST cached about 60 s; anything older than 5 minutes turns the safety label into
"Unknown"; no invented numbers (missing data is shown as missing); top traders and holder data are labelled beta.

## How Solana Mobile is used

- **Mobile Wallet Adapter and Seeker Connect:** connect, Sign-in-with-Solana, and every buy, sell and order is signed in
  the trader's own wallet. On a Seeker, "Sign in with Seeker" (Seeker Connect) does connect and sign-in in one launch.
- **Seed Vault:** keys never leave the phone's secure wallet. The Pulse server holds no keys and cannot move funds.
- **Seeker bonus:** `.skr` names shown for followed wallets, the trader card and the leaderboard; Genesis Token badge
  and 2× prediction points (both checked on chain by the server); SKR pinned in the feed with its own safety label;
  a weekly rank among Seeker owners.
- **Phone-only features:** Sell / Buy buttons on lock-screen notifications, a home and lock-screen widget, biometric
  signing in the wallet.
- **Jupiter on mainnet:** Swap API V2 (`/order`, `/execute`) for buys, a higher priority fee on sells (shown before
  signing), Trigger API V2 for take-profit / stop-loss and trailing-stop orders.

## How it is built

```
app (Expo / React Native, Android)  ──►  Pulse server (Hono, Node)  ──►  CoinGecko REST + WebSocket, Jupiter,
        │                                      │                           Solana RPC (Helius / QuickNode), FCM
        └── wallet signs via MWA /             └── Supabase Postgres (follows, push tokens, alert state, …)
            Seeker Connect (never leaves the phone)
```

Safety labels, price checks, the late meter, alert rules and prediction settlement are pure functions in
`server/src/rules`, each with tests.

## Run it

You need Node 22, an Android phone or emulator, and a development build (native modules, so Expo Go does not work).

1. **Server**

   ```bash
   cd server
   cp .env.example .env   # COINGECKO_API_KEY, JWT_SECRET, JUPITER_API_KEY; optional HELIUS_API_KEY, Supabase, Firebase
   npm install
   npm run dev
   ```

   With Supabase, run `server/supabase.sql` once in the Supabase SQL editor.

2. **App**

   ```bash
   cp .env.example .env   # EXPO_PUBLIC_API_URL = the server
   npm install
   npx expo prebuild --clean --platform android
   npx expo run:android
   ```

3. **Checks**

   ```bash
   npx tsc --noEmit && npm run lint:check && npm run format:check
   cd server && npm run typecheck && npm test
   ```

Deploying the server and building the release APK: [docs/RELEASE.md](docs/RELEASE.md). Plan vs build:
[docs/PLAN_CHECKLIST.md](docs/PLAN_CHECKLIST.md).

## Things to know

- **Mainnet only.** A devnet wallet shows $0.
- **Jupiter orders need $10.** Under that, Pulse watches the TP/SL levels and alerts you instead.
- **Predictions are points only.** They cannot be bought, sold or cashed out.
- **Not financial advice.** Safety labels are advice from public data, not a promise.

## Built with

[Expo](https://expo.dev), [@solana/kit](https://www.solanakit.com/),
[@wallet-ui/react-native-kit](https://wallet-ui.dev/), Seeker Connect, TanStack Query, Reanimated,
[Hono](https://hono.dev). Data by [CoinGecko](https://www.coingecko.com). Swaps and orders by
[Jupiter](https://jup.ag).
