<div align="center">

<img width="160" alt="Pulse Logo" src="./assets/images/icon.png" style="border-radius: 36px; box-shadow: 0 0 40px rgba(74, 222, 128, 0.28);" />

# Pulse — Native Solana Mobile Trading Terminal

**Trade Solana from your phone. Atomic pair trading, real-time token safety, smart-money tracking, and one-tap exits — built natively for Android & Solana Seeker.**

Pulse turns a Solana phone into a full-stack trading terminal: open atomic Long/Short pairs on Phoenix Eternal in a single signature, inspect protocol-aware CoinGecko safety checks before every swap, attach automated Jupiter Trigger TP/SL exits, parse trade setups with Trade Lens, and monitor positions straight from interactive Android home-screen widgets.

[**Live API ➔**](https://pulse-production-383cc88a.up.railway.app/health) &nbsp;•&nbsp; [![CI](https://github.com/Div1912/Pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Div1912/Pulse/actions) &nbsp;•&nbsp; [![Backend](https://img.shields.io/badge/Backend-Railway-0B0D0E?logo=railway&logoColor=white)](https://pulse-production-383cc88a.up.railway.app/health) &nbsp;•&nbsp; [![Platform](https://img.shields.io/badge/Android-Solana_Seeker-4ADE80?logo=android&logoColor=black)](https://github.com/Div1912/Pulse/releases)

[![Solana Mainnet](https://img.shields.io/badge/Solana-Mainnet_Beta-9945FF?logo=solana&logoColor=white)](https://solscan.io) &nbsp;•&nbsp; [![Data by CoinGecko](https://img.shields.io/badge/Market_Data-CoinGecko_Pro-8DC63F?logo=coingecko&logoColor=white)](https://www.coingecko.com) &nbsp;•&nbsp; [![Swaps by Jupiter](https://img.shields.io/badge/Execution-Jupiter_V2-00D18C)](https://jup.ag) &nbsp;•&nbsp; [![Perps by Phoenix](https://img.shields.io/badge/Pair_Perps-Phoenix_Eternal-F59E0B)](https://github.com/Div1912/Pulse/blob/main/docs/VERSUS.md)

</div>

## Table of Contents

1. [Highlights](#highlights)
2. [2-Minute Judge Walkthrough](#2-minute-judge-walkthrough)
3. [Feature Tour](#feature-tour)
4. [Architecture](#architecture)
5. [Smart Contracts (Solana / Rust)](#smart-contracts-solana--rust)
6. [How CoinGecko API Is Used](#how-coingecko-api-is-used)
7. [API Reference](#api-reference)
8. [Environment Variables](#environment-variables)
9. [Getting Started](#getting-started)
10. [Project Structure](#project-structure)
11. [Security Notes](#security-notes)
12. [Roadmap](#roadmap)
13. [Release Notes](#release-notes)

---

## Highlights

- **Versus (Atomic Pair Trading)** — Go Long one Solana asset and Short another in **one single transaction** on **Phoenix Eternal**, guarded on-chain by our Rust **Spread Guard** program (`~145k CU`, `~760 bytes`). Both legs fill within your ratio and price bounds, or both revert atomically.
- **Protocol-Aware Token Safety** — Real-time CoinGecko risk checks that flag honeypots, thin liquidity, and risky mints while transparently explaining canonical protocol-controlled wrapped and staked assets (`WBTC`, `WETH`, `cbBTC`, `JupSOL`, `JitoSOL`, `mSOL`, `USDC`, `WSOL`).
- **Global Elastic Search (Tokens + Wallets)** — Zero-latency fuzzy and typo-tolerant search (`slana → SOL`, `bitcoin → WBTC`, `jtsl → JitoSOL`), direct Solana mint resolution, recent/popular chips, and automatic watch-only wallet detection from a single search bar.
- **One-Tap Swaps + Auto Exits (Zero App Fee)** — Jupiter V2 swaps with `$0.00` Pulse fee, pre-trade CoinGecko vs. Jupiter price-divergence checks, and automated **Take Profit / Stop Loss / Trailing Stop** orders via Jupiter Trigger V2 that execute even when the app is closed.
- **Trade Lens** — Paste any messy trade signal or chart screenshot to extract entry range, take-profit targets, stop-loss, R:R ratio, and invalidation levels, then track live setups against market prices.
- **Predict Hub (3 Layers)** — Fast 1/5/10-minute candle calls (points + Seeker 2× boost + weekly leaderboard), global event markets, and on-chain **Pulse Markets** Anchor vaults settled via **Pyth Hermes**.
- **Smart Money + Late Meter** — Discover Solana wallets ranked by real 30-day realized PnL and win rate, follow up to 10 wallets, and see exactly how late your entry is before copying a trade.
- **Wallet-First Solana Mobile UX** — Connect via **Mobile Wallet Adapter (MWA)**, **Seeker Connect**, **Seed Vault**, or create/restore a local non-custodial Pulse Wallet with seed phrase recovery.
- **Native Android Widgets & Shortcuts** — Interactive multi-mode home-screen widget (**`Home | Versus | Matrix | Calc`** + **`Privacy`** toggle), app-icon long-press shortcuts (**Versus**, **Trade Lens**, **Trade**, **Receive**), and lock-screen push alerts via Firebase FCM.
- **Optimized Standalone Release APK** — Single-ABI `arm64-v8a` release build with Hermes bytecode, R8 minification, resource shrinking, and lossless `.so` compression (`~46.8 MB`, zero feature or visual compromise).

---

## 2-Minute Judge Walkthrough

1. **Install & Connect** — Install the release APK from [GitHub Releases](https://github.com/Div1912/Pulse/releases). Tap **Connect Solana wallet** (Seeker Connect / Phantom / Solflare / MWA) or create a local Pulse Wallet in seconds.
2. **Explore Markets & Elastic Search** — Open **Markets** or tap the top-right **Search** icon. Type `slana`, `bitcoin`, or paste any Solana mint or wallet address to see instant fuzzy search and transparent protocol-aware safety badges.
3. **Open a Versus Atomic Pair** — Tap the **Versus** bottom tab, pick any Long / Short pair (e.g., `SOL / ETH` or `JUP / DOGE`), toggle **Ratio | Spread %**, inspect the Phoenix margin sheet (`$X.XX`), and review atomic execution bounds with Spread Guard.
4. **Test Predict & Smart Wallets (Zero Funds Needed)** — Open **Predict** to make a 1-minute candle call, or open **Portfolio → Look up any wallet** to inspect real-time holdings and realized PnL read-only.
5. **Optional Live Swap ($1–$2 SOL/USDC)** — Pick any Safe token, tap **Buy** with **TP/SL** enabled, review the clean cost breakdown (`Pulse fee: $0.00`), approve in wallet, and verify the live Solscan signature in **History**.

---

## Feature Tour

### 1 · Home Dashboard & Wallet-First Onboarding

- Full-bleed video onboarding with clean **Get started** and wallet-first sign-in (**Connect Solana wallet** hero CTA via Mobile Wallet Adapter / Seeker Connect, plus local non-custodial wallet creation and seed-phrase recovery).
- Home dashboard displays live portfolio value, quick actions (**Send**, **Receive**, **Scan**, **Lens**, **Predict**), market pulse cards, top-right **History**, **Global Search**, and **Alerts** buttons.

### 2 · Versus — Atomic Pair Trading on Solana Mainnet

- Trade relative strength directly (**Long Asset A / Short Asset B**) instead of taking directional market beta.
- Inline **Ratio | Spread %** live Phoenix Eternal candle charts (`1H`, `1D`, `1W`, `1M`), one-tap `1× · 2× · 3× · 5×` leverage controls, and a slide-up **Phoenix margin** sheet for instant USDC deposit and withdrawal.
- Every open and close transaction is verified on-chain by **Spread Guard** and emits a verifiable **Solscan** execution receipt.
- Full technical runbook and local VM verification evidence: [docs/VERSUS.md](./docs/VERSUS.md).

### 3 · Explore Markets & Global Elastic Search

- Category tabs (**Top**, **Trending**, **New**, **Smart Money**, **DeFi**, **Memes**, **Staking**, **Stables**) with 1-hour mover spotlights (`1h leader` / `1h dip`).
- Transparent risk checklists clearly distinguish canonical wrapped/staked Solana assets (e.g. Wormhole `WBTC` / `WETH`, `JupSOL`, `JitoSOL`, `mSOL`, `USDC`, `WSOL`) from unverified tokens with active mints or concentrated supply.
- Global search combines **0ms local fuzzy matching** (Levenshtein typo tolerance, alias expansion, subsequence matching) with **180ms remote CoinGecko & direct Solana mint lookups**, plus 1-tap watch-only wallet inspection when a wallet address is pasted.

### 4 · Swaps, Auto Exits & Portfolio Activity

- **Jupiter Swap V2** execution with zero Pulse fee and automatic CoinGecko price-sanity guardrails.
- **Jupiter Trigger V2** OCO Take-Profit / Stop-Loss and Trailing Stop orders that stay active while the phone is locked.
- Unified **History** screen with filter pills (**All | Swaps | Versus | Transfers | Predict**), fee breakdowns, and direct Solscan links.
- Real-time **Firebase FCM push notifications** and rich edge-to-edge **in-app notification banners** for incoming transfers, swaps, Versus executions, price alerts, and prediction settlements.

### 5 · Native Android Home Widget & App Shortcuts

- **Responsive Android Widget** (`Compact`, `Standard`, and `Expanded` layouts) built with `react-native-android-widget` featuring 4 interactive modes directly on the home screen:
  - **Home** — Portfolio summary & quick status
  - **Versus** — Active pair P&L and leg status
  - **Matrix** — Relative strength movers with deep links into Versus
  - **Calc** — Quick position-size and leverage reference
  - **Privacy toggle** — Masks dollar balances with a single tap
- **Android App Icon Long-Press Shortcuts** — Jump straight into **Versus**, **Trade Lens**, **Trade**, or **Receive** from the launcher icon.

---

## Architecture

```mermaid
graph TD
    %% Styling
    classDef mobile fill:#1e1e1e,stroke:#4ade80,stroke-width:2px,color:#fff;
    classDef server fill:#1e1e1e,stroke:#60a5fa,stroke-width:2px,color:#fff;
    classDef db fill:#1e1e1e,stroke:#a78bfa,stroke-width:2px,color:#fff;
    classDef solana fill:#1e1e1e,stroke:#facc15,stroke-width:2px,color:#fff;
    classDef external fill:#1e1e1e,stroke:#f87171,stroke-width:2px,color:#fff;

    subgraph Client ["Android / Solana Seeker App (Expo + React Native)"]
        UI["Screens & Glass UI<br/>(Reanimated, FlashList, Skia)"]
        Wallet["Non-Custodial Signer<br/>(MWA, Seeker Connect, Seed Vault)"]
        Widget["Native Android Widget<br/>& App Shortcuts"]
    end

    subgraph Backend ["Pulse API Server (Hono / TypeScript on Railway)"]
        MarketAPI["Feed, Elastic Search & Safety Rules"]
        TradeAPI["Swap, Trigger Exits & History API"]
        VersusAPI["Versus Live Builder & Phoenix Sync"]
        PredictAPI["Predict Hub, Crank & Trade Lens"]
        AlertWorker["WS Watchers & FCM Push Dispatcher"]
    end

    subgraph Storage ["Persistence & Push"]
        Supabase["Supabase PostgreSQL<br/>(Profiles, Follows, Alerts, Exits)"]
        FCM["Firebase Cloud Messaging<br/>(Background Push Notifications)"]
    end

    subgraph Solana ["Solana Blockchain"]
        MainnetRPC["Solana Mainnet RPC<br/>(Helius / QuickNode)"]
        SpreadGuard["Spread Guard Program<br/>(Pinocchio / Rust — Mainnet)"]
        Phoenix["Phoenix Eternal Perps<br/>(Mainnet CLOB)"]
        Jupiter["Jupiter V2 Swap & Trigger<br/>(Mainnet Routing & OCO)"]
        PulseMarkets["Pulse Markets Program<br/>(Anchor / Rust — Devnet)"]
    end

    subgraph Oracles ["Market Data & Oracles"]
        CG["CoinGecko Pro REST + WebSocket<br/>(Pools, Safety, OHLCV, PnL)"]
        Pyth["Pyth Hermes v2<br/>(Oracle Price Feeds)"]
        Groq["Groq Vision / LLM<br/>(Optional Trade Lens OCR)"]
    end

    %% Client <-> Backend
    UI <-->|HTTPS / JSON| MarketAPI
    UI <-->|HTTPS / JSON| TradeAPI
    UI <-->|HTTPS / JSON| VersusAPI
    UI <-->|HTTPS / JSON| PredictAPI
    Widget -->|Deep Links & Cached Snapshot| UI
    Wallet -->|Signed Transactions| MainnetRPC

    %% Backend <-> Storage & Push
    MarketAPI <--> Supabase
    TradeAPI <--> Supabase
    PredictAPI <--> Supabase
    AlertWorker <--> Supabase
    AlertWorker -->|Push Alerts| FCM
    FCM -->|Lock-Screen Delivery| UI

    %% Backend <-> Solana
    TradeAPI <--> Jupiter
    VersusAPI <--> SpreadGuard
    SpreadGuard -->|Atomic 2-Leg CPI| Phoenix
    PredictAPI <--> PulseMarkets
    TradeAPI <--> MainnetRPC
    VersusAPI <--> MainnetRPC

    %% Backend <-> Oracles
    MarketAPI <--> CG
    AlertWorker <-->|Live Price & Trade WS| CG
    PredictAPI <--> Pyth
    PredictAPI -.-> Groq

    %% Apply Styles
    class UI,Wallet,Widget mobile;
    class MarketAPI,TradeAPI,VersusAPI,PredictAPI,AlertWorker server;
    class Supabase,FCM db;
    class MainnetRPC,SpreadGuard,Phoenix,Jupiter,PulseMarkets solana;
    class CG,Pyth,Groq external;
```

---

## Smart Contracts (Solana / Rust)

Pulse ships two custom Rust on-chain programs alongside native integrations with **Phoenix Eternal** and **Jupiter V2**.

### 1 · Spread Guard — `programs/spread-guard/src/lib.rs` (Pinocchio / Rust)

Zero-dependency Pinocchio program that wraps two linked Phoenix Eternal perpetual legs inside a single atomic Solana transaction.

| Instruction       | Description                                                         | On-Chain Invariants Enforced                                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `execute_pair`    | Opens or closes both Long and Short legs via CPI to Phoenix Eternal | Both legs fill in full lots; per-leg execution prices stay within user-signed bounds; `long / short` fill ratio stays under max cap; notional delta between legs stays balanced; close leaves both legs flat |
| `reclaim_receipt` | Reclaims rent from a completed pair receipt PDA                     | Owner signature required; receipt replay protection preserved                                                                                                                                                |

- **Compute & Size Budget**: `~145,000 CU` per atomic pair execution, `~760 bytes` serialized transaction (well below Solana's `1,232`-byte packet limit).
- **Local VM Verification**: Verified against real downloaded Phoenix binaries in `sandbox/` — 7/7 upstream Phoenix tests, 11 Rust unit tests, and 11 acceptance tests covering partial fills, guard rejections, 17 tamper cases, signer checks, and duplicate-intent replay protection.

### 2 · Pulse Markets — `contracts/programs/pulse_markets` (Anchor / Rust)

On-chain pari-mutuel prediction vaults settled autonomously against **Pyth Hermes** oracle prices.

| Instruction              | Description                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `create_market`          | Initializes a price-battle or price-target market vault with deadline and Pyth feed IDs |
| `place_bet`              | Escrows user stake into the YES/NO or Side A/B vault PDA                                |
| `snapshot_open`          | Crank records opening oracle reference prices at lock time                              |
| `settle_market`          | Crank verifies Pyth closing prices and locks winning side                               |
| `claim_payout`           | Winning participants withdraw principal + proportional pool share                       |
| `void_market` / `refund` | Refunds all stakes cleanly if a market cannot settle                                    |

### Deployed Program IDs

| Program                               | Network        | Program ID                                     |
| ------------------------------------- | -------------- | ---------------------------------------------- |
| **Spread Guard** (Atomic Pair Guard)  | Solana Mainnet | `Ed429Dm9J28Kubr4TE4L5sxYdvyknMiwB3FSJE9GpSWv` |
| **Phoenix Eternal** (Perps Engine)    | Solana Mainnet | `EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih` |
| **Pulse Markets** (Prediction Vaults) | Solana Devnet  | `8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7` |

---

## How CoinGecko API Is Used

CoinGecko powers Pulse's market feed, protocol-aware safety checklists, elastic search, smart-money rankings, wallet PnL, and live WebSocket alerts. The API key lives **exclusively on the Pulse server** and is never bundled into the APK.

| CoinGecko Source (`solana`)                                         | How Pulse Uses It                                                                   |
| ------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `/onchain/networks/solana/trending_pools`, `/new_pools`             | Live Trending, Top, and New market tabs                                             |
| `/onchain/pools/megafilter`                                         | Category discovery filtered by liquidity, pool age, and holder count                |
| `/onchain/networks/solana/tokens/{address}/pools`                   | Liquidity, 24h volume, 1h change, buy/sell pressure, and direct mint search         |
| `/onchain/networks/solana/tokens/{address}/info`                    | `gt_score`, top-10 holder share, mint/freeze authority, and honeypot checks         |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{tf}`                  | Interactive token charts and 1/5/10-minute prediction candle settlement             |
| `/onchain/networks/solana/tokens/{address}/top_traders`             | Discovering consistently profitable Solana traders                                  |
| `/onchain/networks/solana/wallets/{address}/trades` & `/pnl`        | 30-day profit, win rate, trade count, and portfolio PnL                             |
| `/onchain/networks/solana/wallets/{address}/balances`               | Live holdings and USD valuations                                                    |
| `/simple/price` (`solana`, `usd-coin` in `inr`/`usd`)               | INR/USD conversions and real-time SOL reference pricing                             |
| WebSocket `OnchainSimpleTokenPrice`, `OnchainTrade`, `OnchainOHLCV` | Sub-second price-drop, liquidity-pull, whale-trade, and followed-wallet push alerts |

---

## API Reference

All endpoints are served by the Hono TypeScript server in `server/src/routes/`:

| Group                  | Endpoints                                                                                      | Purpose                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| **Auth & Handles**     | `POST /auth/siws`, `POST /auth/google`, `GET/POST /handles`                                    | Sign-In-With-Solana (SIWS), Google OAuth, and `.skr` / username handles      |
| **Markets & Search**   | `GET /feed`, `GET /search`, `GET /tokens/:mint`, `GET /news`                                   | Risk-checked feeds, elastic search + mint lookup, detailed safety checklists |
| **Swaps & Exits**      | `POST /swap/quote`, `POST /swap/execute`, `POST /trigger/*`, `GET/POST /exits`                 | Jupiter V2 swaps, Trigger V2 TP/SL/trailing orders, price-watch exits        |
| **Versus & Perps**     | `GET /versus/live/*`, `POST /versus/live/open`, `POST /versus/live/close`, `GET/POST /perps/*` | Phoenix Eternal margin, live pair ratios, atomic Spread Guard tx building    |
| **Predict & Lens**     | `GET/POST /predict/*`, `GET/POST /predict/pulse/*`, `POST /lens/parse`                         | Candle calls, global predictions, Pyth-settled Pulse Markets, Trade Lens     |
| **Portfolio & Alerts** | `GET /portfolio/:address`, `GET /history`, `GET /smart`, `GET/POST /alerts`, `POST /send/*`    | Balances, PnL, unified activity feed, smart wallets, FCM alert registration  |

---

## Environment Variables

### Server — `server/.env` (copy from `server/.env.example`)

```env
# Market Data (server-only)
COINGECKO_API_KEY=...
COINGECKO_PLAN=pro                       # pro or demo
COINGECKO_STREAM=on                      # set "off" to disable WebSocket stream

# Execution & Solana RPC
JUPITER_API_KEY=...
HELIUS_API_KEY=...                       # or set SOLANA_RPC_URL directly
SOLANA_RPC_URL=
PORT=8787

# Auth & Persistence
JWT_SECRET=...                           # 32-byte random hex string
SIWS_DOMAIN=pulse
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...                  # server-only — never expose to client

# Firebase Push Notifications (server-only)
FIREBASE_SERVICE_ACCOUNT=...             # JSON string on Railway (or FIREBASE_SERVICE_ACCOUNT_FILE locally)

# Pulse Markets (Devnet) & Oracles
PULSE_MARKETS_PROGRAM_ID=8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7
PULSE_MARKETS_CLUSTER=devnet
PULSE_MARKETS_RPC=https://api.devnet.solana.com
PYTH_HERMES_URL=https://hermes.pyth.network
PYTH_API_KEY=...

# Optional: Trade Lens screenshot extraction (server-only)
GROQ_API_KEY=...
GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
```

### Mobile App — `.env` (copy from `.env.example`)

```env
# App only talks to the Pulse backend; zero API secrets are ever bundled into the APK
EXPO_PUBLIC_API_URL=https://pulse-production-383cc88a.up.railway.app
```

---

## Getting Started

### Prerequisites

- **Node.js 22+** and **npm**
- **Android SDK + JDK 17** (native modules require a development or release build; Expo Go is not supported)
- **Rust + Solana CLI / Anchor** _(optional — only needed to rebuild or redeploy on-chain programs)_

### 1 · Run the Backend Server

```bash
git clone https://github.com/Div1912/Pulse.git
cd Pulse/server
cp .env.example .env      # fill in COINGECKO_API_KEY, JUPITER_API_KEY, JWT_SECRET, etc.
npm install
npm run dev
# → http://localhost:8787/health
```

If using Supabase, apply `server/supabase.sql` once in your Supabase SQL editor.

### 2 · Run the Android App

```bash
cd ..
cp .env.example .env      # set EXPO_PUBLIC_API_URL
npm install
npx expo prebuild --platform android
npx expo run:android
```

### 3 · Build Optimized Standalone Release APK

```bash
cd android
NODE_ENV=production EXPO_PUBLIC_API_URL=https://pulse-production-383cc88a.up.railway.app \
  ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
# Output: android/app/build/outputs/apk/release/app-release.apk (~46.8 MB)
```

### 4 · Run Verification Suite

```bash
# Mobile app: TypeScript, ESLint, Prettier
npx tsc --noEmit && npm run lint:check && npm run format:check

# Server: TypeScript + 426 Vitest unit & route tests
cd server && npm run typecheck && npm test

# Spread Guard smart contract: Rust unit tests
cd ../programs/spread-guard && cargo test
```

---

## Project Structure

```text
Pulse/
├── src/
│   ├── app/                          # Expo Router stack & bottom-tab screens
│   │   ├── (tabs)/                   # Home, Markets, Trade, Versus, Portfolio
│   │   ├── alerts.tsx                # Dedicated top-level Alerts screen
│   │   ├── lookup.tsx                # Global Elastic Search (Tokens + Wallet)
│   │   ├── token/[mint].tsx          # Token chart, safety checklist & quick buy
│   │   └── ...                       # History, Lens, Predict, Review, Send/Receive
│   ├── features/
│   │   ├── auth/                     # MWA, Seeker Connect, Google & local wallet
│   │   ├── feed/                     # Explore markets & 0ms fuzzy elastic search
│   │   ├── versus/                   # Atomic pair trading UI, charts & Phoenix margin
│   │   ├── trade/                    # Swaps, review modal & Jupiter Trigger exits
│   │   ├── lens/                     # Trade Lens parser & live setup tracker
│   │   ├── predict/                  # Candle calls, global events & Pulse Markets
│   │   ├── portfolio/                # Holdings, PnL, watch-only lookup & history
│   │   ├── alerts/                   # FCM registration, notifications & toasts
│   │   └── widget/                   # Multi-mode Android home widget & snapshot sync
│   └── shared/                       # Liquid Glass UI primitives, tokens, API client
├── server/
│   └── src/
│       ├── routes/                   # 20+ Hono route modules + Vitest suites (426 tests)
│       ├── rules/                    # Pure safety, verified-assets, late-meter & alert rules
│       └── services/                 # CoinGecko REST/WS, Jupiter, Phoenix, Pyth, FCM
├── programs/
│   └── spread-guard/                 # Pinocchio Rust atomic pair-trading guard (Mainnet)
├── contracts/
│   └── programs/pulse_markets/       # Anchor Rust prediction market vaults (Devnet)
├── sandbox/                          # Local VM harness + Phoenix binaries + test evidence
├── docs/                             # Architecture, Release, Testing & Versus runbooks
└── assets/                           # Brand icons, headers & ambient looping videos
```

---

## Security Notes

- **Non-custodial by design** — Private keys never leave the user's device (Seed Vault, MWA wallet, or local encrypted secure storage). The Pulse server never holds user keys and cannot sign transactions on a user's behalf.
- **Zero secrets in APK** — All third-party credentials (`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `SUPABASE_SECRET_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `PYTH_API_KEY`, `GROQ_API_KEY`) stay strictly on the server. Release bundles are scanned before shipping.
- **On-chain atomicity & replay protection** — Spread Guard validates exact lot fills, price bounds, ratio limits, and unique nonce PDAs inside the Solana runtime so partial single-leg exposure cannot occur.
- **Honest market data** — CoinGecko REST responses are cached ~60s; stale data (>5 min) degrades labels to `Unknown`, and protocol-controlled wrapped/staked assets show transparent custodial/bridge explanations rather than misleading warnings.
- **Disclaimer** — Safety labels and Trade Lens setups are informational signals derived from public on-chain and market data, not financial advice.

---

## Roadmap

- [x] Wallet-first Solana Mobile auth (MWA, Seeker Connect, Seed Vault, local wallet + seed recovery)
- [x] CoinGecko live markets with protocol-aware risk checklists
- [x] Binance-grade global elastic search (fuzzy token search + mint & wallet auto-detection)
- [x] Zero-fee Jupiter V2 swaps + automated Jupiter Trigger V2 TP/SL & trailing exits
- [x] Versus atomic pair trading on Solana Mainnet (Phoenix Eternal + Spread Guard)
- [x] Trade Lens setup extraction & live tracking
- [x] 3-layer Predict Hub (1/5/10m calls + global markets + Pyth-settled Pulse Markets)
- [x] Smart-money wallet rankings, late meter & watch-only portfolios
- [x] Multi-mode Android home-screen widget & launcher shortcuts
- [x] Lossless-optimized `arm64-v8a` standalone Release APK (`~46.8 MB`)
- [ ] Solana dApp Store submission & signed production keystore release
- [ ] External smart-contract security audit for `pulse_markets` mainnet promotion
- [ ] `.skr` domain resolution directly inside Global Search & Send flows
- [ ] Cross-margin multi-pair Versus basket strategies

---

## Release Notes

All signed Android APK builds, version history, and changelogs are published on **GitHub Releases**:

👉 **[View all releases →](https://github.com/Div1912/Pulse/releases)**

---

## Documentation & Links

- [Architecture Overview](./docs/ARCHITECTURE.md)
- [Versus Atomic Pair Trading Runbook](./docs/VERSUS.md)
- [Release & APK Build Guide](./docs/RELEASE.md)
- [Testing Guide](./docs/TESTING.md)
- [Solana Mobile Documentation](https://docs.solanamobile.com/)
- [CoinGecko API](https://www.coingecko.com/en/api)
- [Jupiter Developer Portal](https://dev.jup.ag/)

---

<div align="center">

Built natively for Solana Mobile & Seeker · Data by CoinGecko · MIT License

</div>
