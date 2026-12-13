# Pulse

**Trade Solana from your phone. Know first, exit first.**

Pulse is an Android app for the Solana Seeker, built for the CoinGecko × Superteam India "Long Tail" hackathon. It
helps a small trader decide whether a long-tail token is safe to buy, buy it with one tap, and get out in time when
things go wrong. All market data comes from CoinGecko.

## What it does

- **Discover:** trending and new Solana tokens, each with a plain-words safety label (Safe, Risky, Danger, Unknown)
  worked out from CoinGecko pool and token data.
- **Token screen:** live chart, safety checks, buy amount, and a smart-money row (which top wallets hold it and how
  far above their entry the price is).
- **Buy and sell:** Jupiter swaps. Pay with USDC or SOL. A calm receipt first, then your wallet signs. Pulse adds no
  fee and never holds keys.
- **Smart Money:** top wallets by realized profit, wallet profiles, follow up to 10 wallets.
- **Alerts:** a held coin drops 15 % in 30 minutes, its liquidity is pulled, a followed wallet buys, a take-profit,
  stop-loss or trailing-stop level is reached, and a 9:00 IST morning summary. Drop and liquidity alerts have Sell
  half / Sell all buttons.
- **Predict:** call whether the next 1, 5 or 10 minute candle closes up or down. Points only, weekly leaderboard,
  nothing to buy and nothing to cash out.
- **Portfolio and share card:** holdings and today's move in ₹ or $, positions from Pulse trades, a share card.
- **Guest mode:** feed, token screens, smart wallets and read-only wallet lookup work without a wallet.

## How it is built

```
app (Expo / React Native, Android)  ──►  server (Hono, Node)  ──►  CoinGecko, Jupiter, Solana RPC, Expo push
        │                                      │
        └── wallet signs via Mobile Wallet     └── JSON stores (users, follows, alerts, exits, trades, predictions)
            Adapter (never leaves the phone)
```

- The app only talks to the Pulse server. The CoinGecko and Jupiter keys live on the server and are never in the app
  or in git.
- The server never holds a wallet key. Swaps are built by Jupiter and signed in the user's wallet.
- Safety labels, price checks, alert rules and prediction settlement are pure functions in `server/src/rules`, each
  with tests.

CoinGecko endpoints used: trending and new pools, token info, token pools, pool OHLCV (minute, hour, day), token
trades, top traders, wallet balances, and simple price (USDC to INR, SOL to USD). Wallet balances and top traders need
a plan that includes the onchain wallet endpoints.

## Run it

You need Node 22, an Android phone or emulator, and a development build (the app uses native modules, so Expo Go does
not work).

1. **Server**

   ```bash
   cd server
   cp .env.example .env   # fill in COINGECKO_API_KEY, JWT_SECRET, JUPITER_API_KEY
   npm install
   npm run dev
   ```

2. **App**

   ```bash
   cp .env.example .env   # set EXPO_PUBLIC_API_URL to the server (LAN IP in dev)
   npm install
   npm run android
   ```

3. **Checks**

   ```bash
   npx tsc --noEmit && npm run lint:check && npm run format:check
   cd server && npm run typecheck && npm test
   ```

Deploying the server and building the release APK: see [docs/RELEASE.md](docs/RELEASE.md).

## Things to know

- **Exits are alerts, not on-chain orders.** Pulse checks the price about once a minute and tells you when a take-profit,
  stop-loss or trailing-stop level is reached. It does not sell for you. See D-58 in `docs/PROGRESS.md`.
- **Smart-money data is beta.** CoinGecko lists trades per token, so followed-wallet alerts only cover the tokens in the
  smart-money ranking.
- **Predictions are points only.** They cannot be bought, sold or cashed out.
- **Not financial advice.** Safety labels are advice from public data, not a promise.

## Docs

`docs/PRODUCT.md` (screens and rules), `docs/ARCHITECTURE.md`, `docs/IMPLEMENTATION.md`, `docs/TESTING.md` (demo
script and test plan), `docs/PROGRESS.md` (every decision, newest last), `docs/design/UI_CONSTITUTION.md`.

## Built with

[Expo](https://expo.dev), [@solana/kit](https://www.solanakit.com/),
[@wallet-ui/react-native-kit](https://wallet-ui.dev/), TanStack Query, Reanimated, [Hono](https://hono.dev). Data by
[CoinGecko](https://www.coingecko.com). Swaps by [Jupiter](https://jup.ag).
