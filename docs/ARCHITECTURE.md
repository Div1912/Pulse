# Pulse — Architecture

How Pulse is built. What the user sees is in `PRODUCT.md`; build order is in
`IMPLEMENTATION.md`. Anything marked **(verify)** is confirmed in the Day-1 spikes and the
result recorded in `PROGRESS.md → Spike results`.

---

## 1. System map

```
┌──────────────────────── Phone (Seeker / any Android) ────────────────────────┐
│ Pulse app (Expo RN)                         Wallet app (Seed Vault / MWA)    │
│  screens · TanStack Query · MMKV            signs every message + tx         │
│  api client (REST) · ws client (live)  ◄──MWA / Seeker Connect──►            │
│  expo-notifications (actions) · widget                                       │
└───────────────┬───────────────────────────────────────────────────────────────┘
                │ HTTPS REST + WSS  (only EXPO_PUBLIC_API_URL / _WS_URL)
┌───────────────▼──────────────── Pulse backend (Node 22, Hono) ───────────────┐
│ auth (SIWS → JWT)   market (CoinGecko proxy + cache)   rules (safety, late)  │
│ trade (Jupiter Swap proxy)   exits (Jupiter Trigger proxy)                   │
│ alert engine (CoinGecko WS + 60 s backup poll)   wallet watcher (follows)    │
│ prediction service (lock · settle · points)   push sender (Expo Push → FCM)  │
│ Postgres (users, follows, trades, predictions, alerts…)                      │
│ holds API keys · holds NO wallet keys · cannot move funds                    │
└──────┬──────────────────────┬──────────────────────┬────────────────────────┘
       │                      │                      │
   CoinGecko API          Jupiter APIs           Solana RPC (Helius)
   REST + WebSocket       Swap V2, Trigger V2    SGT check, .skr, fee est.
```

Money only moves when the user signs on the phone. The backend builds/proxies transactions
and relays them; it never sees a private key.

## 2. Repo layout

```
/                         Expo app (template root, unchanged location)
  app.json                package id, plugins (notifications, widget), scheme
  src/app/                routes (see §3)
  src/features/…          feature code
  src/shared/
    api/client.ts         fetch wrapper: base URL, JWT header, zod parse, error mapping
    api/types.ts          response types (mirrors server/src/api-types.ts)
    ws/client.ts          one WebSocket to backend, auto-reconnect w/ backoff, topic subscribe
    time.ts               server clock offset
    format.ts             money/percent/amount/age formatting (₹, $, compact)
    tokens.ts             design tokens (from design/DESIGN_SYSTEM.md)
    storage.ts            MMKV keys + SecureStore for session token
  server/
    package.json  tsconfig.json  drizzle.config.ts  .env.example
    src/
      index.ts            Hono app, routes, ws upgrade, start jobs
      env.ts              zod-validated env
      db/schema.ts        Drizzle tables (§5)
      routes/             auth, market, trade, exits, wallets, portfolio, predict, alerts
      services/
        coingecko/rest.ts       typed client + 60 s cache + /key usage
        coingecko/ws.ts         socket manager (subscribe sets, reconnect, ping/pong)
        jupiter/swap.ts         /order, /execute
        jupiter/trigger.ts      auth, vault, deposit, orders, cancel, history
        solana/sgt.ts  solana/skr.ts
        push.ts                 Expo Push API, batching, receipts
      jobs/
        alert-engine.ts         price/liquidity windows → N1/N2
        wallet-watcher.ts       poll followed wallets' trades → N3
        exits-watcher.ts        poll Jupiter order history → N4
        predict-settle.ts       settle due predictions → N5
        smart-wallets.ts        rebuild ranking hourly
        morning-summary.ts      09:00 IST → N6
      rules/              pure functions + tests: safety, late, cost, priceCheck, predict
      api-types.ts        shared response shapes
```

`server/` is excluded from the app's `tsconfig.json`, ESLint and Metro (`metro.config.js`
blockList) so the app never bundles it.

## 3. App navigation (expo-router)

```
src/app/
  _layout.tsx                 providers, splash gate, notification response handler
  index.tsx                   boot gate: redirects to the target chosen by use-boot.ts (PRODUCT §5 S0)
  (dev)/…                     template wallet/settings/tools screens, removed in P10 (D-28)
  (onboarding)/_layout.tsx
  (onboarding)/welcome.tsx    S1 slides
  (onboarding)/connect.tsx    S2
  (onboarding)/sign-in.tsx    S3
  (onboarding)/setup.tsx      S4
  (tabs)/_layout.tsx          bottom nav (frosted) + header (title, Wallet pill)
  (tabs)/discover.tsx         T1 Discover (Trending / New / Smart money) — `/` is the boot gate
  (tabs)/smart-money.tsx      T3 Smart Money
  (tabs)/portfolio.tsx        T4 Portfolio
  (tabs)/alerts.tsx           T5 Alerts
  token/[mint].tsx            S5 Token + buy
  trade/review.tsx            S6 Review receipt (sheet; params: mint, amountUsd, tp, sl, trailing, source)
  trade/result.tsx            S8  (modal)
  trade/sell.tsx              S9  (modal; params: mint, pct?, alertId?)
  exits/[mint].tsx            S10 (modal)
  predict/index.tsx           T2 Predict hub (entry point: Q-06)
  predict/[mint].tsx          S11
  wallet/[address].tsx        S12
  account.tsx                 S14 account sheet → settings
  lookup.tsx                  S15
  share.tsx                   S16 (modal)
```
S7 Danger confirm is a dialog component inside the buy feature, not a route.
S13 is merged into `(tabs)/alerts.tsx`. Deep links: `pulse://trade/sell?mint=…&pct=50&alertId=…` etc. — used by notification actions.

### App state
- **Server data:** TanStack Query (stale times: feed 15 s, token 15 s, portfolio 30 s,
  wallets 5 min). Live updates from the ws client write into the query cache
  (`queryClient.setQueryData`).
- **Session:** `useSession()` store (nanostores, already in the template): `{ token, user }`
  persisted in SecureStore; `user` mirror in MMKV for instant boot.
- **Wallet:** `useMobileWallet()` from `@wallet-ui/react-native-kit` (template). A thin
  `features/wallet/wallet-service.ts` wraps it: `connect()`, `signIn(payload)`,
  `signMessage(bytes)`, `signTransaction(b64) → b64`. Seeker Connect plugs in behind the
  same interface (**D-12**, see §7.1).
- **Cluster:** mainnet only in production; template cluster switcher removed from UI.

## 4. Backend API (all JSON; auth = `Authorization: Bearer <pulse JWT>` unless "public")

| Method & path | Auth | Purpose |
|---|---|---|
| GET `/health` · GET `/time` | public | health; server epoch ms |
| POST `/auth/siws/nonce` | public | returns full SIWS payload (domain, nonce, issuedAt, expirationTime +5 min, statement, chainId `solana:mainnet`) |
| POST `/auth/siws/verify` | public | `{address, nonce, signature[], signedMessage[]}` → `{token, user, isNew}` |
| GET `/me` · PATCH `/me` | user | profile; update currency, lossLimitUsd, alert toggles |
| POST `/me/push-token` | user | store Expo push token |
| GET `/feed?tab=trending\|new\|smart` | public | cards with safety + context line + `updatedAt` |
| GET `/tokens/:mint` | public | token info, main pool, safety checklist, smart buys, `updatedAt` |
| GET `/tokens/:mint/ohlcv?tf=1m\|5m\|15m\|1h\|4h\|1d` | public | candles for chart |
| GET `/fx` | public | USD→INR rate + age |
| POST `/swap/order` | user | `{side, mint, amount, amountUnit}` → `{requestId, transaction(b64), cost{…}, priceCheck{ok, diffPct}, quoteExpiresAt}` |
| POST `/swap/execute` | user | `{requestId, signedTransaction(b64)}` → `{signature, status}`; records trade |
| POST `/exits/auth/challenge` · `/exits/auth/verify` | user | proxy Jupiter Trigger auth; stores the Jupiter JWT server-side for this user (24 h) |
| POST `/exits/prepare` | user | resolves/registers vault, crafts deposit → `{depositRequestId, transaction(b64)}` |
| POST `/exits/create` | user | `{type: oco\|trailing, …, depositRequestId, depositSignedTx}` → `{orderId, txSignature}` |
| GET `/exits?mint=` · POST `/exits/:id/cancel` | user | list / cancel (cancel may return a tx to sign — verify) |
| GET `/wallets/top` | public | ranked smart wallets + top predictors |
| GET `/wallets/:address` | public | profile: pnl, trades, holdings, `.skr` |
| GET `/late?wallet=&mint=` | public | late meter + sold-half warning |
| GET/POST/DELETE `/follows` | user | list / follow (max 10) / unfollow |
| GET `/portfolio/:address` | public | balances, today/all-time PnL, positions + exit status |
| GET `/predict/state?mint=&tf=` | public* | eligibility, nextCandleOpen, lockAt, serverNow, momentum, myCall (*myCall if authed) |
| POST `/predict` | user | `{mint, tf, direction, candleOpen}` → call or 409 `locked`/`duplicate`/`ineligible` |
| GET `/predict/me` · GET `/predict/leaderboard?week=` | user / public | stats; weekly top 50 + my rank |
| GET `/alerts` · POST `/alerts/:id/opened` | user | inbox; analytics for "opened" |

Error shape everywhere: `{ error: { code, message, action? } }` — `message` is user-readable.

### Backend → app WebSocket (`/ws?token=`)
Topics the app subscribes to: `price:<mint>`, `candle:<pool>:<tf>`, `portfolio:<address>`.
Messages: `{topic, data, ts}`. Fallback when the socket is down: polling every 5 s on the
open screen only.

## 5. Data model (Postgres, Drizzle)

```
users            id uuid pk · wallet text unique · skr_name · is_genesis bool · genesis_mints text[]
                 currency ('INR'|'USD') · loss_limit_usd numeric null · alert_prefs jsonb
                 created_at · last_seen_at
siws_nonces      nonce pk · payload jsonb · expires_at · used_at
push_tokens      user_id · token · updated_at              (pk user_id, token)
follows          user_id · wallet · created_at             (pk user_id, wallet)
holdings         user_id · mint · amount text · value_usd numeric · updated_at   (refreshed 60 s)
trades           id · user_id · side · input_mint · output_mint · in_amount · out_amount
                 usd_value · price_usd · signature unique · status · source (feed|alert|copy|predict)
                 created_at
exit_orders      id · user_id · jup_order_id · mint · type (oco|trailing) · tp_usd · sl_usd
                 trailing_bps · status · created_at · updated_at
jup_sessions     user_id pk · jwt (encrypted) · expires_at
predictions      id · user_id · mint · pool · tf (1|5|10) · candle_open timestamptz · direction
                 status (pending|won|lost|void) · open_px · close_px · points · created_at · settled_at
                 unique (user_id, mint, tf, candle_open)
user_stats       user_id pk · streak · best_streak · points_total · calls · correct
alerts           id · user_id · type · mint · dedupe_key · payload jsonb · sent_at · opened_at
wallet_scores    wallet pk · skr_name · pnl_30d_usd · win_rate · trades · updated_at
```
In-memory (single instance): REST cache (LRU, 60 s), liquidity snapshots per pool (ring
buffer 70 min, 1-min resolution), price windows per held token (30 min), WS subscription sets.

## 6. CoinGecko integration (network `solana`, Pro API, key server-side)

| Use | Endpoint | Cache / cadence |
|---|---|---|
| Trending tab | `/onchain/networks/solana/trending_pools` | 60 s |
| New tab | `/onchain/networks/solana/new_pools` + `/onchain/pools/megafilter` | 60 s |
| Safety: pool | `/onchain/networks/solana/pools/{pool}` (reserve, volume, txns, created_at) | 60 s |
| Safety: token | `/onchain/networks/solana/tokens/{mint}/info` (gt_score, holders/top-10, authorities, honeypot — **verify field names**) | 5 min |
| Main pool of a token | `/onchain/networks/solana/tokens/{mint}/pools` (pick max reserve) | 5 min |
| Chart + settlement | `/onchain/networks/solana/pools/{pool}/ohlcv/{minute\|hour\|day}?aggregate=` | chart 30 s; settle: no cache |
| Smart wallets | `/onchain/networks/solana/tokens/{mint}/top_traders` (beta) | 1 h |
| Wallet profit | `/onchain/wallets/{address}/pnl` (**verify periods → "today"**) | 60 s |
| Wallet trades | `/onchain/networks/solana/wallets/{address}/trades` | poll 45 s for followed |
| Balances | `/onchain/wallets/{address}/balances` | 60 s |
| INR | `/simple/price?ids=usd-coin&vs_currencies=usd,inr` | 5 min |
| Usage | `/key` | 10 min, logged |
| Live | WS channels `OnchainSimpleTokenPrice`, `OnchainTrade`, `OnchainOHLCV` | streaming |

**WebSocket manager (`services/coingecko/ws.ts`):** CoinGecko WS is beta, paid plans,
100 subscriptions per channel per socket, up to 10 sockets (Analyst), 0.1 credit per message,
server pings every 10 s and drops after 20 s without pong. Manager keeps desired sets
(held mints ∪ open prediction screens ∪ followed wallets' recent pools), diffs on change,
shards over sockets in groups of 100, reconnects with exponential backoff (1 s → 30 s),
and falls back to the 60 s REST poll for any token it can't subscribe. URL / auth / message
format: **verify** on Day 1 and record in PROGRESS.

**Budget rules:** subscribe only for tokens users hold (≥ $1) and active prediction screens;
unsubscribe 2 min after the last viewer leaves. Log credits from `/key` every 10 min.

## 7. Solana and Jupiter

### 7.1 Wallet (D-12)
- **Path used everywhere:** MWA via `@wallet-ui/react-native-kit` (already working in this
  repo — "verified Solana Mobile Android and MWA baseline"). Works with the Seeker wallet,
  Phantom, Solflare and Fake Wallet.
- **Seeker Connect:** add `@solana-mobile/seeker-connect-react-native` for the native
  "Connect with Seeker" button when `walletAvailability() === 'certified'`. It sits behind
  `wallet-service.ts`, so screens don't care. It needs `identity.uri` to be an **https** URL
  (not `pulse://`) → use the backend's https domain (Q-02). If it misbehaves, ship MWA only —
  that alone satisfies the "MWA or Seeker Connect" rule.
- Transactions arrive from the backend as base64; app decodes to bytes, wallet
  **signTransaction** (not sign-and-send), app returns signed base64 to the backend, backend
  submits via Jupiter `/execute`. One wallet launch per signature.

### 7.2 Swap (Jupiter Swap API V2, `https://api.jup.ag/swap/v2`, header `x-api-key`)
```
app            backend                         Jupiter
 │ POST /swap/order ─►│ GET /order?inputMint&outputMint&amount&taker ─►│
 │                    │◄── {transaction, requestId, inAmount, outAmount, feeBps, …}
 │                    │ CoinGecko price → priceCheck, cost breakdown
 │◄─ {tx b64, cost, priceCheck, requestId}
 │ wallet.signTransaction
 │ POST /swap/execute {requestId, signedTx} ─► POST /execute ─►│
 │◄─ {signature, status}  (trade row written; holdings refresh; WS subscribe mint)
```
- Slippage: Jupiter's real-time estimator on `/order` (default). Priority fee: set by
  Jupiter managed landing; the cost box shows it. Higher priority for alert-sells: **verify**
  whether `/order` accepts a priority level; if not, accept default (Q-04).
- Jupiter's own fee (0–50 bps depending on pair) is shown as "Jupiter fee". Pulse sets no
  referral fee → "Pulse fee $0.00".
- Quotes expire; if the user waits > 20 s, re-quote before opening the wallet.

### 7.3 Exits (Jupiter Trigger API V2, `https://api.jup.ag/trigger/v2`)
Sequence after a confirmed buy with exits on:
1. If no valid Jupiter JWT for this user: `POST /auth/challenge {walletPubkey, type:"message"}`
   → app signs the challenge (signMessage) → `POST /auth/verify` → JWT (24 h), kept
   server-side in `jup_sessions`.
2. `GET /vault` (or `/vault/register` the first time).
3. `POST /deposit/craft {inputMint: token, outputMint: USDC|SOL, userAddress, amount,
   orderType:"price", orderSubType}` → `{requestId, transaction}` → app signs.
4. `POST /orders/price` with `orderType:"oco"`, `tpPriceUsd`, `slPriceUsd` (TP > SL),
   `triggerMint`, `inputAmount`, `expiresAt` (required; we use +30 days), `depositRequestId`,
   `depositSignedTx` → `{id, txSignature, depositConfirmed}`.
   Trailing stop: `orderType:"single"`, `triggerCondition:"below"`, `trailingBps` 50–9000,
   `triggerMint = inputMint`.
- **Minimum order $10.** Under that, exits are disabled in the UI.
- Tokens deposited for an exit sit in the user's Jupiter vault, not the wallet. Selling them
  manually means cancel/withdraw first (Q-03, verify on Day 1).
- Order status for N4: poll order history every 30 s for users with open exits (**verify**
  endpoint path on Manage Orders / Order History pages).

### 7.4 Seeker extras
- **Genesis Token:** server-side after SIWS, `@solana-mobile/skr-genesis-token`
  `getSeekerGenesisTokens(rpc, address)` on mainnet → `is_genesis`, `genesis_mints`.
  One account per Genesis mint for the 2× bonus (anti-Sybil).
- **.skr names:** `@solana-mobile/skr-domain` on the server (reverse lookup needs
  `getProgramAccounts` → paid RPC), cached 24 h; batch-resolved for wallet lists.

## 8. Auth (SIWS → Pulse JWT)
1. `/auth/siws/nonce` builds the whole payload server-side and stores it (5-min TTL,
   single use). `domain` = API host (Q-02).
2. App calls wallet `signIn({...payload, address})`.
3. `/auth/siws/verify`: shape checks (signature 64 bytes), derive public key **from the
   address**, `verifySignIn` against the stored payload, mark nonce used.
4. Upsert user, SGT check, `.skr` lookup → issue JWT (HS256, 30 days, `sub` = user id,
   `wal` = wallet). Rate-limit verify per IP.

## 9. Alert engine
- **Inputs:** CoinGecko WS prices for held mints; 60 s REST backup poll of pool data for
  liquidity; wallet watcher for follows; exits watcher; settle job.
- **Detection:** per mint a 30-min price window → drop % from window high; per pool a 70-min
  liquidity ring buffer → change vs 60 min ago. Rules in `PRODUCT.md §7.4`.
- **Fan-out:** for each user holding the mint (value ≥ $1, prefs on, not in cooldown) →
  build alert (with "you hold $40") → write `alerts` row (dedupe_key) → push.
- **Push:** Expo Push API (`exp.host`) with the Expo push token; uses FCM under the hood
  (Firebase project + `google-services.json` required) **(D-13)**. Android channel
  `alerts` (high importance). Notification **category** `held_drop` with actions
  `SELL_ALL`, `SELL_HALF`; `wallet_buy` with `BUY_20`, `VIEW`; each action
  `opensAppToForeground: true`. Data payload carries `deepLink`.
- **On tap/action** (app `_layout.tsx` listener): map action → deep link
  (`SELL_HALF` → `pulse://trade/sell?mint=…&pct=50&alertId=…`), ensure session, navigate.

## 10. Prediction service
- `GET /predict/state` computes `nextCandleOpen = ceil(serverNow / tf) * tf` and
  `lockAt = nextCandleOpen − 10 s`; if `serverNow > lockAt` the next-next candle is offered.
- `POST /predict` re-computes on the server, rejects if `now > candleOpen − 10 s`, checks
  eligibility, pins the pool, inserts (unique constraint enforces one call).
- `predict-settle` job every 15 s: pending rows with `candleOpen + tf + 60 s ≤ now` →
  fetch minute/5-min OHLCV for the pool covering the window → decide won/lost/void →
  update `user_stats` (points ×2 if genesis, streak) in one DB transaction → push N5.
  Retries until 10 min after close, then void.
- Live candle on S11: backend relays CoinGecko `OnchainOHLCV` for that pool (1m/5m) over the
  app WebSocket. Momentum = buys ÷ (buys + sells) over the last 5 min from pool `transactions.m5`.

## 11. Widget and share card
- **Widget:** `react-native-android-widget` (Expo config plugin). Data written to shared
  storage by the app on open and by a background task triggered on a data push
  (`portfolio_update`). Widget render = small JSX tree; tap → `pulse://portfolio`.
- **Share card:** render a React view off-screen → `react-native-view-shot` → `expo-sharing`.

## 12. Environment

`server/.env.example`
```
PORT=8787
DATABASE_URL=postgres://…
JWT_SECRET=…
JUP_SESSION_KEY=…            # encrypts stored Jupiter JWTs
SIWS_DOMAIN=api.pulse.example
COINGECKO_API_KEY=…
COINGECKO_BASE_URL=https://pro-api.coingecko.com/api/v3
COINGECKO_WS_URL=…           # verify
JUPITER_API_KEY=…
SOLANA_RPC_URL=https://mainnet.helius-rpc.com/?api-key=…
EXPO_ACCESS_TOKEN=…          # optional, for Expo push security
```
App `.env.example`: `EXPO_PUBLIC_API_URL=https://…`, `EXPO_PUBLIC_WS_URL=wss://…`.

**Hosting:** Railway (Node 22 service + Railway Postgres), one instance (in-memory state is
fine at hackathon scale). Domain over https (needed for SIWS domain and Seeker Connect uri).

## 13. Security checklist
- Keys only in server env; APK secrets scan before release (TESTING §6).
- Backend never accepts a public key from the client for verification.
- Every money endpoint validates mint, amount limits (max $1,000 per trade in v1 — D-14),
  and that `taker`/`userPubkey` equals the session wallet.
- CORS off (mobile only), rate limits on auth and order endpoints.
- Logs never contain JWTs or signed transactions in full.
