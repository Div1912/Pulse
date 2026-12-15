<div align="center">

<img width="160" alt="Pulse Logo" src="./assets/images/icon.png" style="border-radius: 36px; box-shadow: 0 0 40px rgba(74, 222, 128, 0.28);" />

# Pulse · Native Solana Mobile Trading Terminal

**Developed by:** [@Div1912](https://github.com/Div1912) & [@ukcreations](https://github.com/ukcreations)

**Trade Solana from your phone with atomic pair trading, structured trade plans, risk first perpetuals, and automated exits, built natively for Android & Solana Seeker.**

Pulse turns a Solana phone into a complete trading terminal: open atomic Long/Short pairs on Phoenix Eternal in a single wallet signature, convert raw trade calls or chart screenshots into graded plans with Trade Lens, size perpetuals by your maximum dollar loss, attach Jupiter Trigger exits, send via `@pulse` handles, and monitor positions from native Android home screen widgets.

[**Download APK (v1.1.0) ➔**](https://github.com/Div1912/Pulse/releases/tag/v1.1.0) &nbsp;•&nbsp; [**Live API ➔**](https://pulse-production-383cc88a.up.railway.app/health) &nbsp;•&nbsp; [![CI](https://github.com/Div1912/Pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Div1912/Pulse/actions) &nbsp;•&nbsp; [![Backend](https://img.shields.io/badge/Backend-Railway-0B0D0E?logo=railway&logoColor=white)](https://pulse-production-383cc88a.up.railway.app/health) &nbsp;•&nbsp; [![Platform](https://img.shields.io/badge/Android-Solana_Seeker-4ADE80?logo=android&logoColor=black)](https://github.com/Div1912/Pulse/releases)

[![Solana Mainnet](https://img.shields.io/badge/Solana-Mainnet_Beta-9945FF?logo=solana&logoColor=white)](https://solscan.io) &nbsp;•&nbsp; [![Data by CoinGecko](https://img.shields.io/badge/Market_Data-CoinGecko_Pro-8DC63F?logo=coingecko&logoColor=white)](https://www.coingecko.com) &nbsp;•&nbsp; [![Swaps by Jupiter](https://img.shields.io/badge/Execution-Jupiter_V2-00D18C)](https://jup.ag) &nbsp;•&nbsp; [![Perps by Phoenix](https://img.shields.io/badge/Pair_Perps-Phoenix_Eternal-F59E0B)](https://github.com/Div1912/Pulse/blob/main/docs/VERSUS.md)

</div>

## Table of Contents

1. [What Is Pulse: Problem & Solution](#what-is-pulse-problem--solution)
2. [Highlights](#highlights)
3. [Feature Tour (Screenshots 1 to 12)](#feature-tour-screenshots-1-to-12)
4. [System Architecture](#system-architecture)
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

## What Is Pulse: Problem & Solution

### Who We Are

Pulse is a native, noncustodial Solana trading terminal engineered specifically for Android and Solana Seeker devices. Instead of squeezing desktop web dApps into a mobile browser, Pulse brings institutional execution guardrails, live charting, risk calculation, and onchain settlement into a fast native mobile workflow where your wallet signs every transaction.

### The Problem

- **Fragmented Desktop Workflow**: Active Solana traders constantly jump between five separate browser tabs for charts, token safety scanners, perpetual venues, Telegram/X calls, and portfolio trackers. None of that translates cleanly to mobile.
- **Blind Mobile Execution**: Most mobile crypto wallets only offer simple market swaps with zero risk budgeting, no built in invalidation or take profit planning, and no way to validate whether a trade setup makes sense before signing.
- **Unhedged Pair Trading Risk**: Traders who want to express relative strength (such as Long SOL against Short ETH) normally have to place two separate orders. If one leg fills and the other fails or slips, the trader is left holding unintended directional exposure.
- **Noisy Safety Signals**: Generic scanners often misclassify canonical wrapped or staked Solana assets (such as `WBTC`, `WETH`, `JupSOL`, or `JitoSOL`) alongside genuinely malicious tokens without explaining protocol context.

### Our Solution

- **Atomic Pair Trading with Spread Guard**: Pulse's **Versus** engine executes both Long and Short Phoenix Eternal perpetual legs inside a single Solana transaction verified onchain by our custom Rust **Spread Guard** program. Both legs fill inside your ratio and price limits, or the entire transaction reverts cleanly.
- **Structured Trade Plans via Trade Lens**: Paste any trade call or chart screenshot into **Trade Lens** to extract entry range, stop loss, and multiple targets into a graded **Plan Check (A to D)** with automatic dollar risk sizing, fresh quote checks at approval, and instant **Practice Mode**.
- **Risk First Spot & Perpetuals**: Size perp positions directly from your maximum planned dollar loss at stop, inspect live order books, funding history, and interactive candlestick charts, and attach automated Jupiter Trigger take profit, stop loss, or trailing exits to spot buys.
- **Complete Native Mobile Stack**: Combines protocol aware CoinGecko safety checks, Pyth settled prediction battles, instant `@pulse` handle payments, reconciled portfolio P&L with CSV export, lock screen push notifications, and interactive Android home screen widgets in one 48.85 MB standalone APK.

---

## Highlights

- **Versus (Atomic Pair Trading)**: Go Long one Solana asset and Short another in a single transaction on **Phoenix Eternal**, guarded onchain by our Rust **Spread Guard** program (`~145k CU`, `~760 bytes`). Both legs fill within your ratio and price bounds, or both revert together.
- **Trade Lens (Signal to Graded Plan)**: Paste any trade call or chart screenshot to extract entry zone, stop loss, and multiple profit targets, grade the setup with an **A to D Plan Check**, size by exact dollar risk, watch entry levels, or test risk free in **Practice Mode**.
- **Risk First Perpetuals**: Trade Phoenix Eternal perps with interactive pinch to zoom candlestick charts (`MA`, `EMA`, `VWAP`), live order book and recent trades, funding history with hold cost estimates, and position sizing driven by your maximum dollar loss at stop.
- **Spot Swaps, Limit Orders & Automated Exits**: Execute Jupiter V2 swaps with `$0.00` Pulse fee, place single price limit orders, and attach automated **Take Profit**, **Stop Loss**, and **Trailing Stop** orders via Jupiter Trigger V2 that stay active even when the app is closed.
- **Protocol Aware Token Safety**: Live CoinGecko risk analysis that flags honeypots, thin liquidity, and risky mints while transparently explaining canonical wrapped and staked Solana assets (`WBTC`, `WETH`, `cbBTC`, `JupSOL`, `JitoSOL`, `mSOL`, `USDC`, `WSOL`).
- **Pulse Predict (3 Layers)**: Fast 1/5/10 minute directional calls, global event markets, and onchain **Pulse Markets** Anchor vaults settled transparently with **Pyth Hermes** oracle price feeds.
- **Instant `@pulse` Handle P2P Payments**: Send and receive SOL or USDC using readable `@pulse` handles or QR codes, settled directly on Solana Mainnet with full Solscan receipts.
- **Portfolio, Reconciled P&L & Smart Money**: Track live net worth, realized P&L, active positions, caller scorecards, CSV exports, shareable PnL cards, smart money rankings, and watched wallet alerts.
- **Wallet First Solana Mobile UX & Native Widgets**: Connect via **Mobile Wallet Adapter (MWA)**, **Seeker Connect**, **Seed Vault**, or a local noncustodial wallet with seed phrase recovery, paired with multi mode Android home screen widgets (`Home | Versus | Matrix | Calc` + `Privacy`), launcher shortcuts, and Firebase FCM push alerts.

---

## Feature Tour (Screenshots 1 to 12)

### 1 · Welcome

Wallet first onboarding with instant Solana wallet connection, Google sign in, desktop trader import, and guest market browsing.

<img width="300" alt="1 Welcome" src="./Sccrenshot/1%20Welcome.jpeg" />

### 2 · Home Screen

Live portfolio balance, asset allocation bar, quick actions for Trade, Perps, Scan & Pay, and Send, plus real time top market movers.

<img width="300" alt="2 Home Screen" src="./Sccrenshot/2%20Home%20Screen.jpeg" />

### 3 · Market

Explore Solana markets with category tabs, watchlists, hourly leader and dip spotlights, link pasting, and transparent token safety badges.

<img width="300" alt="3 Market" src="./Sccrenshot/3%20Market.jpeg" />

### 4 · Swap

Fast Jupiter V2 spot swaps with zero Pulse app fee, quick balance percentage presets, and optional automated exit protection.

<img width="300" alt="4 Swap" src="./Sccrenshot/4%20Swap.jpeg" />

### 5 · Predict

Live token battles, global event markets, and quick directional calls settled transparently through Pyth oracle price feeds.

<img width="300" alt="5 Predict" src="./Sccrenshot/5%20Predict.jpeg" />

### 6 · Versus

Atomic Long vs Short pair trading on Solana Mainnet with live ratio and spread charts, leverage controls, and Phoenix margin management.

<img width="300" alt="6 Versus" src="./Sccrenshot/6%20Versus.jpeg" />

### 7 · Perp

Interactive candlestick charts with MA, EMA, and VWAP overlays, live order book depth, and risk first position sizing by dollar loss.

<img width="300" alt="7 Perp" src="./Sccrenshot/7%20Perp.jpeg" />

### 8 · Trade Lens

Converts any trade setup or chart screenshot into a graded Plan Check with exact risk sizing, live entry range tracking, and Practice mode.

<img width="300" alt="8 Trade lens" src="./Sccrenshot/8%20Trade%20lens.jpeg" />

### 9 · P2P Send

Send SOL or USDC directly to readable `@pulse` handles or scanned QR codes with instant onchain recipient resolution.

<img width="300" alt="9 P2p send" src="./Sccrenshot/9%20P2p%20send.jpeg" />

### 10 · Portfolio

Real time net worth, realized P&L reconciliation, active position tracking, wallet lookup, and shareable performance cards.

<img width="300" alt="10 Portfolio" src="./Sccrenshot/10%20Portfolio.jpeg" />

### 11 · Transaction History

Unified onchain activity ledger across Swaps, Versus, Transfers, and Predict with category filters, fee visibility, and CSV export.

<img width="300" alt="11 Transaction history" src="./Sccrenshot/11%20Transaction%20history.jpeg" />

### 12 · Verified Onchain

Real Solana Mainnet proof on Solscan confirming both Long XRP and Short DOGE legs filled inside one atomic Phoenix Eternal transaction.

<img width="300" alt="12 Verified onchain" src="./Sccrenshot/12%20Verified%20onchain.jpeg" />

---

## System Architecture

```mermaid
graph TD
    %% Styling
    classDef mobile fill:#1e1e1e,stroke:#4ade80,stroke-width:2px,color:#fff;
    classDef server fill:#1e1e1e,stroke:#60a5fa,stroke-width:2px,color:#fff;
    classDef db fill:#1e1e1e,stroke:#a78bfa,stroke-width:2px,color:#fff;
    classDef solana fill:#1e1e1e,stroke:#facc15,stroke-width:2px,color:#fff;
    classDef external fill:#1e1e1e,stroke:#f87171,stroke-width:2px,color:#fff;

    subgraph Client ["Android & Solana Seeker App (Expo + React Native)"]
        UI["Native Trading Screens<br/>(Candlesticks, Reanimated, Skia, FlashList)"]
        Wallet["Noncustodial Signer<br/>(MWA, Seeker Connect, Seed Vault, Local Key)"]
        Widget["Native Android Widgets<br/>& Launcher Shortcuts"]
    end

    subgraph Backend ["Pulse API Server (Hono / TypeScript on Railway)"]
        MarketAPI["Markets, Screener, Link Resolver & Safety"]
        TradeAPI["Jupiter Swaps, Limit Orders & Trigger Exits"]
        VersusAPI["Versus Atomic Builder & Phoenix Perps Engine"]
        LensPredict["Trade Lens Plan Check, Predict Hub & Crank"]
        PortfolioAPI["Reconciled P&L, Handles, Activity & CSV"]
        Workers["Price, Funding, Wallet & Incoming Watchers"]
    end

    subgraph Storage ["Persistence & Push"]
        Supabase["Supabase PostgreSQL<br/>(Handles, Alerts, Watchlists, Plans, Exits)"]
        FCM["Firebase Cloud Messaging<br/>(Background Push Delivery)"]
    end

    subgraph Solana ["Solana Blockchain"]
        MainnetRPC["Solana Mainnet RPC<br/>(Helius / QuickNode)"]
        SpreadGuard["Spread Guard Program<br/>(Pinocchio Rust on Mainnet)"]
        Phoenix["Phoenix Eternal Perps<br/>(Mainnet CLOB)"]
        Jupiter["Jupiter V2 Swap, Limit & Trigger<br/>(Mainnet Execution)"]
        PulseMarkets["Pulse Markets Program<br/>(Anchor Rust on Devnet)"]
    end

    subgraph Oracles ["Market Data & Oracles"]
        CG["CoinGecko Pro REST + WebSocket<br/>(Pools, Safety, OHLCV, Wallet PnL)"]
        DS["DexScreener API<br/>(Solana Pair & Link Resolution)"]
        Pyth["Pyth Hermes v2<br/>(Oracle Settlement Feeds)"]
        Groq["Groq Vision LLM<br/>(Optional Trade Lens OCR)"]
    end

    %% Client <-> Backend
    UI <-->|HTTPS / JSON| MarketAPI
    UI <-->|HTTPS / JSON| TradeAPI
    UI <-->|HTTPS / JSON| VersusAPI
    UI <-->|HTTPS / JSON| LensPredict
    UI <-->|HTTPS / JSON| PortfolioAPI
    Widget -->|Deep Links & Cached Snapshot| UI
    Wallet -->|Signed Transactions| MainnetRPC

    %% Backend <-> Storage & Push
    MarketAPI <--> Supabase
    TradeAPI <--> Supabase
    LensPredict <--> Supabase
    PortfolioAPI <--> Supabase
    Workers <--> Supabase
    Workers -->|Push Alerts| FCM
    FCM -->|Lock Screen Notifications| UI

    %% Backend <-> Solana
    TradeAPI <--> Jupiter
    VersusAPI <--> SpreadGuard
    SpreadGuard -->|Atomic 2 Leg CPI| Phoenix
    VersusAPI <--> Phoenix
    LensPredict <--> PulseMarkets
    TradeAPI <--> MainnetRPC
    VersusAPI <--> MainnetRPC
    PortfolioAPI <--> MainnetRPC

    %% Backend <-> Oracles
    MarketAPI <--> CG
    MarketAPI <--> DS
    Workers <-->|Live Price & Trade WS| CG
    LensPredict <--> Pyth
    LensPredict -.-> Groq

    %% Apply Styles
    class UI,Wallet,Widget mobile;
    class MarketAPI,TradeAPI,VersusAPI,LensPredict,PortfolioAPI,Workers server;
    class Supabase,FCM db;
    class MainnetRPC,SpreadGuard,Phoenix,Jupiter,PulseMarkets solana;
    class CG,DS,Pyth,Groq external;
```

---

## Smart Contracts (Solana / Rust)

Pulse ships two custom Rust onchain programs alongside native integrations with **Phoenix Eternal** and **Jupiter V2**.

### 1 · Spread Guard (`programs/spread-guard/src/lib.rs`, Pinocchio / Rust)

Zero dependency Pinocchio program that wraps two linked Phoenix Eternal perpetual legs inside a single atomic Solana transaction.

| Instruction       | Description                                                         | Onchain Invariants Enforced                                                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `execute_pair`    | Opens or closes both Long and Short legs via CPI to Phoenix Eternal | Both legs fill in full lots; per leg execution prices stay within user signed bounds; `long / short` fill ratio stays under max cap; notional delta between legs stays balanced; close leaves both legs flat |
| `reclaim_receipt` | Reclaims rent from a completed pair receipt PDA                     | Owner signature required; receipt replay protection preserved                                                                                                                                                |

- **Compute & Size Budget**: `~145,000 CU` per atomic pair execution, `~760 bytes` serialized transaction (well below Solana's `1,232` byte packet limit).
- **Local VM Verification**: Verified against real downloaded Phoenix binaries in `sandbox/` across 7/7 upstream Phoenix tests, 11 Rust unit tests, and 11 acceptance tests covering partial fills, guard rejections, 17 tamper cases, signer checks, and duplicate intent replay protection.

### 2 · Pulse Markets (`contracts/programs/pulse_markets`, Anchor / Rust)

Onchain pool based prediction vaults settled autonomously against **Pyth Hermes** oracle prices.

| Instruction              | Description                                                                             |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `create_market`          | Initializes a price battle or price target market vault with deadline and Pyth feed IDs |
| `place_bet`              | Escrows user stake into the YES/NO or Side A/B vault PDA                                |
| `snapshot_open`          | Crank records opening oracle reference prices at lock time                              |
| `settle_market`          | Crank verifies Pyth closing prices and locks winning side                               |
| `claim_payout`           | Winning participants withdraw principal plus proportional pool share                    |
| `void_market` / `refund` | Refunds all stakes cleanly if a market cannot settle                                    |

### Deployed Program IDs

| Program                               | Network        | Program ID                                     |
| ------------------------------------- | -------------- | ---------------------------------------------- |
| **Spread Guard** (Atomic Pair Guard)  | Solana Mainnet | `Ed429Dm9J28Kubr4TE4L5sxYdvyknMiwB3FSJE9GpSWv` |
| **Phoenix Eternal** (Perps Engine)    | Solana Mainnet | `EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih` |
| **Pulse Markets** (Prediction Vaults) | Solana Devnet  | `8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7` |

---

## How CoinGecko API Is Used

CoinGecko powers Pulse's market feeds, screener filters, protocol aware safety checklists, candlestick charts, smart money rankings, wallet PnL, and live WebSocket alerts. The API key lives exclusively on the Pulse server and is never bundled into the APK.

| CoinGecko Source (`solana`)                                         | How Pulse Uses It                                                                  |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `/onchain/networks/solana/trending_pools`, `/new_pools`             | Live Trending, Top, and New market tabs                                            |
| `/onchain/pools/megafilter`                                         | Category discovery and screener filtering by liquidity, pool age, and holder count |
| `/onchain/networks/solana/tokens/{address}/pools`                   | Liquidity, 24h volume, 1h change, buy/sell pressure, and direct mint resolution    |
| `/onchain/networks/solana/tokens/{address}/info`                    | `gt_score`, top 10 holder share, mint/freeze authority, and honeypot checks        |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{tf}`                  | Interactive candlestick charts and 1/5/10 minute prediction candle settlement      |
| `/onchain/networks/solana/tokens/{address}/top_traders`             | Discovering consistently profitable Solana traders                                 |
| `/onchain/networks/solana/wallets/{address}/trades` & `/pnl`        | 30 day profit, win rate, trade count, and portfolio PnL                            |
| `/onchain/networks/solana/wallets/{address}/balances`               | Live holdings and USD valuations                                                   |
| `/simple/price` (`solana`, `usd-coin` in `inr`/`usd`)               | INR/USD conversions and live SOL reference pricing                                 |
| WebSocket `OnchainSimpleTokenPrice`, `OnchainTrade`, `OnchainOHLCV` | Instant price alert, liquidity pull, whale trade, and watched wallet push delivery |

---

## API Reference

All endpoints are served by the Hono TypeScript server in `server/src/routes/`:

| Group                     | Endpoints                                                                                                              | Purpose                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Auth & Settings**       | `POST /auth/siws`, `POST /auth/google`, `GET/POST /handles`, `GET/PUT /settings`                                       | Sign In With Solana (SIWS), Google OAuth, `@pulse` handles, and synced preferences       |
| **Markets & Links**       | `GET /feed`, `GET /tokens/:mint`, `GET /tokens/:mint/trades`, `POST /resolve`, `GET/POST /watchlist`, `GET /news`      | Risk checked feeds, screener filters, live trades, DexScreener/Birdeye/pump.fun resolver |
| **Swaps, Limits & Exits** | `POST /swap/quote`, `POST /swap/execute`, `GET/POST /orders/*`, `POST /trigger/*`, `GET/POST /exits`                   | Jupiter V2 swaps, single price limit orders, Trigger V2 TP/SL/trailing exits             |
| **Versus & Perps**        | `GET /versus/live/*`, `POST /versus/live/open`, `POST /versus/live/close`, `GET/POST /perps/*`, `GET/POST /practice/*` | Phoenix Eternal margin, atomic Spread Guard pair tx builder, order book, funding & paper |
| **Trade Lens & Predict**  | `POST /lens/parse`, `GET/POST /lens/*`, `GET/POST /predict/*`, `GET/POST /predict/pulse/*`                             | Structured trade plans, Plan Check grading, candle calls, global & Pyth Pulse Markets    |
| **Portfolio & Alerts**    | `GET /portfolio/:address`, `GET /history`, `GET /smart`, `GET/POST /price-alerts`, `GET/POST /alerts`, `POST /send/*`  | Reconciled P&L, CSV activity feed, smart wallets, price & watched wallet FCM alerts      |

---

## Environment Variables

### Server (`server/.env`, copy from `server/.env.example`)

```env
# Market Data (server only)
COINGECKO_API_KEY=...
COINGECKO_PLAN=pro                       # pro or demo
COINGECKO_STREAM=on                      # set "off" to disable WebSocket stream

# Execution & Solana RPC
JUPITER_API_KEY=...
HELIUS_API_KEY=...                       # or set SOLANA_RPC_URL directly
SOLANA_RPC_URL=
PORT=8787

# Auth & Persistence
JWT_SECRET=...                           # 32 byte random hex string
SIWS_DOMAIN=pulse
SUPABASE_URL=...
SUPABASE_SECRET_KEY=...                  # server only; never expose to client

# Firebase Push Notifications (server only)
FIREBASE_SERVICE_ACCOUNT=...             # JSON string on Railway (or FIREBASE_SERVICE_ACCOUNT_FILE locally)

# Pulse Markets (Devnet) & Oracles
PULSE_MARKETS_PROGRAM_ID=8jRXSkudijqt99sZXUPJVgjckoW7RniYMEjqxjq9vhw7
PULSE_MARKETS_CLUSTER=devnet
PULSE_MARKETS_RPC=https://api.devnet.solana.com
PYTH_HERMES_URL=https://hermes.pyth.network
PYTH_API_KEY=...

# Optional: Trade Lens screenshot extraction (server only)
GROQ_API_KEY=...
GROQ_MODEL=meta-llama/llama-4-scout-17b-16e-instruct
```

### Mobile App (`.env`, copy from `.env.example`)

```env
# App only talks to the Pulse backend; zero API secrets are bundled into the APK
EXPO_PUBLIC_API_URL=https://pulse-production-383cc88a.up.railway.app
```

---

## Getting Started

### Prerequisites

- **Node.js 22+** and **npm**
- **Android SDK + JDK 17** (native modules require a development or release build; Expo Go is not supported)
- **Rust + Solana CLI / Anchor** _(optional, only needed to rebuild or redeploy onchain programs)_

### 1 · Run the Backend Server

```bash
git clone https://github.com/Div1912/Pulse.git
cd Pulse/server
cp .env.example .env      # fill in COINGECKO_API_KEY, JUPITER_API_KEY, JWT_SECRET, etc.
npm install
npm run dev
# -> http://localhost:8787/health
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
# Output: android/app/build/outputs/apk/release/app-release.apk (~48.85 MB)
```

### 4 · Run Verification Suite

```bash
# Mobile app: TypeScript, ESLint, Prettier
npx tsc --noEmit && npm run lint:check && npm run format:check

# Server: TypeScript + 474 Vitest unit & route tests (91 suites)
cd server && npm run typecheck && npm test

# Spread Guard smart contract: Rust unit tests
cd ../programs/spread-guard && cargo test

# Pulse Markets smart contract: Anchor Rust tests
cd ../../contracts && cargo test
```

---

## Project Structure

```text
Pulse/
├── src/
│   ├── app/                          # Expo Router stack & bottom tab routes
│   │   ├── (onboarding)/             # Welcome & wallet first onboarding flow
│   │   ├── (tabs)/                   # Home, Markets, Trade, Versus, Portfolio
│   │   ├── lens/                     # Trade Lens scanner, plans & inbox screens
│   │   ├── perps/                    # Phoenix Eternal perps & practice screens
│   │   ├── predict/                  # Predict Hub & Pulse Markets screens
│   │   ├── token/                    # Token detail, candlestick charts & trades
│   │   ├── wallet/                   # Wallet manager, recovery & watch setup
│   │   └── *.tsx                     # Alerts, Exits, History, Orders, Send, Scan, Review
│   ├── features/
│   │   ├── auth/                     # MWA, Seeker Connect, Google & local wallet
│   │   ├── feed/                     # Explore markets, screener & link resolution
│   │   ├── versus/                   # Atomic pair trading UI, charts & Phoenix margin
│   │   ├── perps/                    # Risk first perps, order book & funding history
│   │   ├── trade/ swap/ orders/      # Swaps, limit orders, review & Jupiter Trigger exits
│   │   ├── lens/                     # Trade Lens parser, Plan Check & live tracker
│   │   ├── predict/                  # Candle calls, global events & Pulse Markets
│   │   ├── portfolio/ history/       # Reconciled P&L, equity curve, CSV & Solscan feed
│   │   ├── send/ pay/ handle/        # @pulse handle payments & QR scanning
│   │   ├── alerts/ watch/ smart/     # Price alerts, watched wallets & smart money
│   │   └── widget/                   # Multi mode Android home widgets & snapshot sync
│   └── shared/                       # Glass UI primitives, indicators, hooks & API client
├── server/
│   ├── src/
│   │   ├── routes/                   # 30+ Hono route modules + Vitest suites (474 tests)
│   │   ├── rules/                    # Safety, Plan Check, link parse, indicators & P&L rules
│   │   └── services/                 # CoinGecko REST/WS, Jupiter, Phoenix, Pyth, FCM
│   ├── supabase.sql                  # Postgres schema for persistence & alerts
│   └── package.json                  # Isolated server runtime & test configuration
├── programs/
│   └── spread-guard/                 # Pinocchio Rust atomic pair guard (Solana Mainnet)
├── contracts/
│   └── programs/pulse_markets/       # Anchor Rust prediction vaults (Solana Devnet)
├── android/                          # Native Android Gradle project, widgets & shortcuts
├── plugins/                          # Custom Expo config plugins for native Android setup
├── sandbox/                          # Local VM harness, Phoenix binaries & test evidence
├── scripts/                          # APK secret scanner & build verification scripts
├── docs/                             # Architecture, Release, Testing & Versus runbooks
├── assets/                           # App icons, token assets & ambient looping videos
├── Sccrenshot/                       # Sequenced app screenshots (1 to 12) for documentation
├── .github/workflows/ci.yml          # Automated CI for App, Server & both Rust programs
├── app.json                          # Expo native configuration & Android permissions
├── eas.json                          # EAS build profiles
├── metro.config.js                   # Metro bundler configuration
├── package.json                      # Mobile app dependencies & verification scripts
└── tsconfig.json                     # TypeScript strict configuration
```

---

## Security Notes

- **Noncustodial by design**: Private keys never leave the user's device (Seed Vault, MWA wallet, or local encrypted secure storage). The Pulse server never holds user keys and cannot sign transactions on a user's behalf.
- **Zero secrets in APK**: All external credentials (`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `SUPABASE_SECRET_KEY`, `FIREBASE_SERVICE_ACCOUNT`, `PYTH_API_KEY`, `GROQ_API_KEY`) stay strictly on the server. Release APKs are scanned with `scripts/scan-apk-secrets.mjs` before publishing.
- **Onchain atomicity & replay protection**: Spread Guard validates exact lot fills, price bounds, ratio limits, and unique nonce PDAs inside the Solana runtime so partial single leg exposure cannot occur.
- **Honest market data**: CoinGecko REST responses are cached ~60s; stale data (>5 min) degrades labels to `Unknown`, and protocol controlled wrapped or staked assets display transparent custodial explanations rather than misleading warnings.
- **Disclaimer**: Safety labels, Plan Check grades, and Trade Lens setups are informational tools derived from public onchain and market data, not financial advice.

---

## Roadmap

- [x] Wallet first Solana Mobile auth (MWA, Seeker Connect, Seed Vault, local wallet + seed recovery)
- [x] CoinGecko live markets with screener filters and protocol aware risk checklists
- [x] Interactive pinch to zoom candlestick charts (`MA`, `EMA`, `VWAP`) and DexScreener/Birdeye/pump.fun link resolution
- [x] Zero app fee Jupiter V2 swaps, single price limit orders, and automated Jupiter Trigger V2 TP/SL & trailing exits
- [x] Versus atomic pair trading on Solana Mainnet (Phoenix Eternal + Spread Guard)
- [x] Risk first Phoenix Eternal perpetuals with live order book, funding history, and Practice Mode
- [x] Trade Lens setup extraction, A to D Plan Check grading, and live setup tracking
- [x] 3 layer Predict Hub (1/5/10m calls + global markets + Pyth settled Pulse Markets)
- [x] Reconciled portfolio P&L, equity curve, caller scorecard, CSV export, and `@pulse` handle P2P payments
- [x] Multi mode Android home screen widgets, launcher shortcuts, and price/wallet FCM push alerts
- [x] Optimized `arm64-v8a` standalone Release APK (`48.85 MB`)
- [ ] Solana dApp Store submission & signed production keystore release
- [ ] External smart contract security review before promoting `pulse_markets` to Mainnet
- [ ] Recurring DCA orders & Telegram inbox forwarding
- [ ] Cross margin multi pair Versus basket strategies

---

## Release Notes

All signed Android APK builds, SHA256 checksums, and changelogs are published on **GitHub Releases**:

👉 **[Download Pulse v1.1.0 & View All Releases →](https://github.com/Div1912/Pulse/releases/tag/v1.1.0)**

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
