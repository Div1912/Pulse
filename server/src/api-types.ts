/** Response shapes shared with the app (copied into src/shared/api/types.ts; keep in sync). */
export type SafetyLabel = 'safe' | 'risky' | 'danger' | 'unknown'

export type FeedTab =
  'top' | 'watchlist' | 'trending' | 'new' | 'smart' | 'memes' | 'defi' | 'staking' | 'stables' | 'stocks'

export interface FeedCard {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  /** USD price as CoinGecko returns it (string, so tiny prices keep their digits). */
  priceUsd: string | null
  /** Percent change over the last hour, e.g. 38.2 */
  change1hPct: number | null
  label: SafetyLabel
  /** Plain-words reason for Risky/Danger/Unknown, else null. */
  reason: string | null
  /** CoinGecko gt_score, shown next to Safe. */
  score: number | null
  /** One-line context under the price. */
  context: string
  liquidityUsd: number | null
  poolAddress: string
  /** SKR, the Seeker token, pinned at the top of Trending (plan §07 Seeker bonus). */
  seeker: boolean
}

export interface FeedResponse {
  tab: FeedTab
  cards: FeedCard[]
  /** ISO time the data was fetched from CoinGecko. */
  updatedAt: string
}

export type ChecklistStatus = 'ok' | 'warn' | 'bad' | 'unknown'

export interface ChecklistItem {
  id: string
  title: string
  detail: string
  status: ChecklistStatus
}

export interface TokenLinks {
  website: string | null
  twitter: string | null
  telegram: string | null
  dexscreener: string
  solscan: string
}

export interface TokenTradeRow {
  txHash: string
  side: 'buy' | 'sell'
  volumeUsd: number | null
  priceUsd: number | null
  wallet: string
  smart: boolean
  at: number
}

export interface TokenTradesResponse {
  mint: string
  trades: TokenTradeRow[]
  updatedAt: string
}

export interface ScreenerFilter {
  minLiquidityUsd?: number | null
  maxLiquidityUsd?: number | null
  minChange1hPct?: number | null
  safety?: 'all' | 'safe' | 'safe_risky'
  sort?: 'default' | 'liquidity' | 'change1h' | 'score'
}

export interface TokenDetail {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  priceUsd: string | null
  change1hPct: number | null
  change24hPct: number | null
  poolAddress: string
  liquidityUsd: number | null
  volume24hUsd: number | null
  fdvUsd: number | null
  top10Pct: number | null
  holders: number | null
  label: SafetyLabel
  reason: string | null
  score: number | null
  checklist: ChecklistItem[]
  links?: TokenLinks
  updatedAt: string
}

export type ChartRange = '1h' | '4h' | '1d' | '7d' | '30d'

export interface ChartResponse {
  range: ChartRange
  /** Oldest first: [unixSeconds, open, high, low, close, volume]. */
  candles: [number, number, number, number, number, number][]
  updatedAt: string
}

export interface Holding {
  /** Token mint; native SOL is reported as wrapped SOL so it opens the same token screen. */
  mint: string
  symbol: string
  name: string
  /** Full-precision amount as text (never parse it for maths). */
  balance: string
  priceUsd: number | null
  valueUsd: number
  change24hPct: number | null
  /** All-time profit on this token (realized + unrealized) from CoinGecko wallet PnL, or null when it has none. */
  pnlUsd: number | null
}

/** All-time profit of a wallet on Solana, from CoinGecko wallet PnL (plan §06). */
export interface WalletPnl {
  realizedUsd: number
  unrealizedUsd: number
  totalUsd: number
}

/** A token the wallet traded through Pulse, with profit worked out from the trade log (not from CoinGecko). */
export interface Position {
  mint: string
  symbol: string
  /** Total USD spent on buys and received from sells. */
  investedUsd: number
  soldUsd: number
  /** Current value of what is still held (0 once fully sold). */
  valueUsd: number
  /** value + sold − invested. */
  pnlUsd: number
  pnlPct: number | null
  /** Average price paid per token over all buys. */
  avgEntryUsd: number | null
  open: boolean
}

export interface PortfolioResponse {
  address: string
  /** Pulse trades only; empty when this wallet never traded through Pulse. */
  positions: Position[]
  /** Sum of position profits (open and closed), or null when there are no Pulse trades. */
  allTimePnlUsd: number | null
  /** The wallet's real all-time profit from CoinGecko wallet PnL, or null when CoinGecko has none. */
  pnl: WalletPnl | null
  totalValueUsd: number
  /** Value change over 24 h, derived from each holding's own 24 h price change. */
  change24hUsd: number | null
  change24hPct: number | null
  holdings: Holding[]
  /** Plain-words warning when part of the list could not be read, else null. */
  note: string | null
  updatedAt: string
}

export interface SwapOrder {
  /** Buy spends USDC or SOL; sell spends the token and receives USDC or SOL. */
  side: 'buy' | 'sell'
  /** Sell only: tokens being sold, exact decimal text. */
  sellAmount: string | null
  /** The asset that is paid (buy) or received (sell) besides the token: USDC or SOL. */
  quoteAsset: 'usdc' | 'sol'
  /** What leaves the wallet, exact decimal text: USDC or SOL for a buy, tokens for a sell. */
  payAmount: string
  /** Token mint being paid (when specified for token-to-token swaps). */
  payMint?: string | null
  /** Symbol of the token being paid, e.g. SOL, USDC, BONK. */
  paySymbol?: string | null
  /** Symbol of the token being received. */
  receiveSymbol?: string | null
  requestId: string
  /** Base64 transaction for the wallet to sign. */
  transaction: string
  mint: string
  /** Buy: USD spent. Sell: USD received (USDC). */
  amountUsd: number
  /** Received amount as exact decimal text: tokens for a buy, USDC or SOL for a sell. */
  receiveAmount: string
  /** What Jupiter will charge per token, and what CoinGecko says it is worth. */
  jupiterPriceUsd: number
  coingeckoPriceUsd: number
  diffPct: number
  router: string | null
  /** Jupiter's own swap fee in percent, when it reports one. Pulse adds no fee. */
  feePct: number | null
  /** Ms epoch after which the quote should be re-requested. */
  quoteExpiresAt: number
  /** Sells: the extra priority fee in SOL so the sell lands in a crash (plan §07), shown before signing; else null. */
  priorityFeeSol: number | null
}

export interface SwapResult {
  status: 'success' | 'failed'
  signature: string | null
  message: string | null
  /** Raw (smallest-unit) amount received, when Jupiter reports it. A buy uses it to size the TP/SL order. */
  outputAmountRaw: string | null
}

/** Tokens for the user's own Jupiter Trigger session. The app keeps them; the Pulse server never stores them. */
export interface TriggerSession {
  accessToken: string
  refreshToken: string
  expiresAt: string
}

/** A deposit for a Jupiter order, ready for the wallet to sign. */
export interface TriggerCraft {
  requestId: string
  transaction: string
  /** What the order will do, for the receipt before signing. */
  summary: string
  /** Exact trigger levels applied when creating an OCO order (null for trailing orders). */
  slPriceUsd?: number | null
  tpPriceUsd?: number | null
}

/** A withdrawal that cancels a Jupiter order, ready for the wallet to sign. */
export interface TriggerCancel {
  requestId: string
  transaction: string
}

export interface User {
  currency: 'INR' | 'USD'
  id: string
  isGenesis: boolean
  lossLimitUsd: number | null
  skrName: string | null
  /** Pulse username without the suffix ("zack" for zack@pulse), or null until the person picks one. */
  handle: string | null
  wallet: string
}

export interface HandleLookup {
  handle: string
  wallet: string
  skrName: string | null
}

export interface HandleCheck {
  handle: string
  available: boolean
  /** Plain-words reason when it is not available, else null. */
  reason: string | null
}

export interface SmartWallet {
  address: string
  /** CoinGecko's label for the address, when it has one. */
  label: string | null
  /** Sum of realized profit across the tokens where this wallet ranks in the top traders. */
  realizedPnlUsd: number
  tokensTraded: number
  tokensInProfit: number
  /** Realized profit over the last 30 days from the wallet's own trades (the ranking key); null when unavailable. */
  pnl30dUsd: number | null
  /** Share of tokens closed in profit over 30 days, whole percent; null with none closed. */
  winPct: number | null
  /** Buys and sells over the last 30 days. */
  trades30d: number | null
}

export interface HeldToken {
  mint: string
  symbol: string
  name: string
  imageUrl: string | null
  priceUsd: string | null
  /** How many ranked smart wallets still hold this token. */
  smartHolders: number
  label: SafetyLabel
}

/** A recent buy by one of the ranked smart wallets, with the late meter (PRODUCT §7.3). */
export interface SmartBuy {
  wallet: string
  walletLabel: string | null
  mint: string
  symbol: string
  imageUrl: string | null
  label: SafetyLabel
  /** What the wallet paid in this buy. */
  amountUsd: number
  at: string
  /** The wallet's average buy price in the last 24 h, and the price now. */
  entryPriceUsd: number
  nowPriceUsd: number
  /** (now − entry) ÷ entry, in percent. Positive = you would pay more than they did. */
  latePct: number
  /** How much of what this wallet bought in the last 24 h it has already sold (0–100). Over 50 shows a warning. */
  soldPct: number
}

export interface SmartMoneyResponse {
  wallets: SmartWallet[]
  heldTokens: HeldToken[]
  /** Newest first. The app shows a followed wallet's buy first. */
  recentBuys: SmartBuy[]
  /** How many tokens the ranking was built from. */
  tokensChecked: number
  /** This week's best Pulse predictors (plan §04 #7), so traders can follow them too. */
  topPredictors: PredictLeaderboardEntry[]
  updatedAt: string
}

export interface FollowsResponse {
  wallets: string[]
  max: number
}

export type AlertType =
  | 'held_drop'
  | 'liquidity_pull'
  | 'held_drop_liquidity_pull'
  | 'take_profit'
  | 'stop_loss'
  | 'followed_buy'
  | 'morning_summary'
  | 'whale_sell'
  | 'whale_buy'
  | 'perp_funding'
  | 'lens_outcome'
  | 'transaction'
  | 'price_alert'

export interface AlertItem {
  id: string
  type: AlertType
  mint: string
  symbol: string
  title: string
  caption: string
  createdAt: string
  read: boolean
  /** Safety label of the token, set on followed-wallet buys so the app can keep Buy off Danger tokens. */
  label: SafetyLabel | null
}

export interface AlertsResponse {
  /** False until the user turns alerts on; the engine only watches wallets that did. */
  enabled: boolean
  /** Which alert types are on: held-token drops (N1), liquidity pulls (N2) and followed-wallet buys (N3) and the morning summary (N6). */
  prefs: { drop: boolean; pull: boolean; followed: boolean; summary: boolean }
  alerts: AlertItem[]
  unread: number
}

export interface FxResponse {
  /** Rupees per US dollar (USDC), from CoinGecko. */
  inrPerUsd: number
  updatedAt: string
}

export type PredictTf = 1 | 5 | 10
export type PredictDirection = 'up' | 'down'
export type PredictOutcome = 'pending' | 'won' | 'lost' | 'void'

export interface PredictCall {
  id: string
  mint: string
  symbol: string
  tf: PredictTf
  direction: PredictDirection
  /** Start of the candle that was called, ms epoch. */
  candleOpen: number
  outcome: PredictOutcome
  /** Points earned (0 unless won). */
  points: number
  /** Why a call was voided, in plain words. */
  note: string | null
}

export interface PredictState {
  eligible: boolean
  /** Plain-words reason when not eligible. */
  reason: string | null
  symbol: string
  tf: PredictTf
  /** Server clock: the app counts down from this, not from the phone's clock. */
  serverNow: number
  /** Start of the next candle (ms epoch) and the last moment a call is accepted for it. */
  candleOpen: number
  lockAt: number
  /** Share of buyers among buyers + sellers in the last 5 min, or null with too few trades. */
  buyersPct: number | null
  /** The signed-in user's call for this candle, if any. */
  myCall: PredictCall | null
}

export interface PredictAccuracy {
  tf: PredictTf
  correct: number
  wrong: number
  /** Percent right; null until 10 settled calls on this timeframe. */
  pct: number | null
}

export interface PredictMe {
  points: number
  streak: number
  /** Points earned since Monday 00:00 IST, and the place among everyone who scored this week (null with none). */
  weekPoints: number
  weekRank: number | null
  weekPlayers: number
  /** True when the wallet holds a Genesis Token or a `.skr` name: a Seeker owner. */
  isSeeker: boolean
  /** Place among Seeker owners who scored this week ("Weekly rank (Seeker)"); null for non-Seeker or no points. */
  seekerRank: number | null
  seekerPlayers: number
  accuracy: PredictAccuracy[]
  recent: PredictCall[]
}

export interface PredictCandles {
  tf: PredictTf
  /** Oldest first: [open time in seconds, open, high, low, close, volume]. Minutes without trades have no candle. */
  candles: [number, number, number, number, number, number][]
  updatedAt: string
  /** True when the forming candle comes from the CoinGecko WebSocket (seconds old), false for the 5 s REST read. */
  live: boolean
}

/**
 * Exit alerts (cut line A): Pulse watches the price and tells you when a target is hit, with Sell buttons.
 * They are not on-chain orders: nothing sells by itself.
 */
export interface ExitAlert {
  mint: string
  symbol: string
  /** Price when the exits were set. */
  basePriceUsd: number
  tpPct: number | null
  slPct: number | null
  tpPriceUsd: number | null
  slPriceUsd: number | null
  /** Trailing stop: falls this far from the highest price seen since it was set. Null when off. */
  trailPct: number | null
  /** Highest price seen since the exits were set (the trailing stop follows it). */
  peakPriceUsd: number
  status: 'active' | 'tp_hit' | 'sl_hit' | 'trail_hit'
  createdAt: string
  /** Jupiter Trigger order id when the exit is a real on-chain order (runs while Pulse is closed); null = Pulse alert. */
  orderId: string | null
}

export interface ExitsResponse {
  exits: ExitAlert[]
}

export type PriceAlertDirection = 'above' | 'below' | 'move_pct'

/** User-defined level or % move price alert for a Solana token or perp market (M1). */
export interface PriceAlert {
  id: string
  kind: 'spot' | 'perp'
  mint: string | null
  symbol: string
  direction: PriceAlertDirection
  targetPriceUsd: number | null
  pct: number | null
  windowMin: number | null
  repeat: boolean
  cooldownMin: number
  enabled: boolean
  createdAt: number
  lastPriceUsd: number | null
  lastFiredAt: number | null
}

export interface PriceAlertsResponse {
  alerts: PriceAlert[]
}

/** Synced per-user token watchlist (M2). */
export interface WatchlistResponse {
  mints: string[]
  cards?: FeedCard[]
}

/** Resolved token from a DexScreener / Birdeye / pump.fun / jup.ag / Solscan / X link (R5). */
export interface ResolveLinkResponse {
  mint: string
  symbol: string
  name: string
  source: string
  poolAddress: string | null
}

/** Unified open order across Jupiter Trigger V2, Pulse exit alerts, and Phoenix perps (T4 + C2). */
export interface OrderRow {
  id: string
  venue: 'jupiter' | 'pulse_alert' | 'phoenix'
  kind: 'limit_buy' | 'limit_sell' | 'tp_sl' | 'trailing' | 'perp_limit'
  symbol: string
  mint: string | null
  side: 'buy' | 'sell'
  triggerPriceUsd: number | null
  tpPriceUsd: number | null
  slPriceUsd: number | null
  sizeUsd: number | null
  expiresAt: string | null
  createdAt: string
  source: 'pulse' | 'external'
  cancellable: boolean
  orderId: string | null
}

export interface OrdersResponse {
  orders: OrderRow[]
}

export type LensInboxStatus = 'new' | 'watching' | 'traded' | 'skipped' | 'expired'

export interface LensInboxItem {
  id: string
  createdAt: number
  rawText: string
  mint: string | null
  symbol: string | null
  source: 'desktop_link' | 'share' | 'paste'
  status: LensInboxStatus
}

export interface LensInboxResponse {
  items: LensInboxItem[]
}

export interface PulseLinkPairResponse {
  code: string
  token: string
  url: string
  expiresAt: number
}

export interface WatchedWalletPref {
  address: string
  alertsEnabled: boolean
  minUsd: number
  sides: 'both' | 'buy' | 'sell'
}

export interface WatchedWalletsResponse {
  wallets: string[]
  prefs?: WatchedWalletPref[]
}

/** Account-synced trading settings with per-key last-write-wins timestamps (C3). */
export interface SyncedSettingEntry<T = unknown> {
  value: T
  updatedAt: number
}

export interface SyncedSettingsPayload {
  buyPresets?: SyncedSettingEntry<number[]>
  tradeSettings?: SyncedSettingEntry<{
    mevProtection: boolean
    priorityLevel: 'low' | 'normal' | 'high'
    slippageBps: number
    slippageMode: 'auto' | 'custom'
  }>
  screenerFilter?: SyncedSettingEntry<Record<string, unknown>>
  lensRiskBudgetUsd?: SyncedSettingEntry<number>
}

export interface SyncedSettingsResponse {
  version: number
  settings: SyncedSettingsPayload
}

/** One trade by the wallet in a token Pulse is tracking (CoinGecko keeps the last 24 h). */
export interface WalletTrade {
  mint: string
  symbol: string
  imageUrl: string | null
  label: SafetyLabel
  kind: 'buy' | 'sell'
  amountUsd: number
  at: string
  /** Buys only, see the late meter (PRODUCT §7.3). Null when it cannot be worked out. */
  latePct: number | null
  /** Buys only: share of what it bought that it has sold since, 0–100. */
  soldPct: number | null
}

/** S12 Wallet profile. Profit and trades come from CoinGecko's beta wallet data, so any part can be missing. */
export interface WalletProfile {
  address: string
  label: string | null
  /** The wallet's all-time profit on Solana from CoinGecko wallet PnL, or null when unavailable. */
  pnl: WalletPnl | null
  /** Place in today's smart-wallet ranking (1 = best), or null when the wallet is not in it. */
  rank: number | null
  realizedPnlUsd: number | null
  /** Last 30 days from the wallet's own trades; null when CoinGecko could not give them. */
  pnl30dUsd: number | null
  winPct: number | null
  trades30d: number | null
  tokensTraded: number | null
  tokensInProfit: number | null
  /** Newest first, last 24 h, only in tokens the ranking tracks. */
  trades: WalletTrade[]
  /** Biggest holdings by value, or null when CoinGecko could not give them. */
  holdings: Holding[] | null
  updatedAt: string
}

export interface PredictLeaderboardEntry {
  rank: number
  wallet: string
  /** `.skr` name or CoinGecko label when known. */
  label: string | null
  /** Points earned this week (Monday 00:00 – Sunday 23:59 IST). */
  points: number
  /** Percent right over all settled calls this week; null with fewer than 10. */
  accuracyPct: number | null
  calls: number
}

/** T2 weekly leaderboard: top 50 and the signed-in user's own place. */
export interface PredictLeaderboard {
  /** "seeker": Seeker owners only (Genesis Token or `.skr` name), the plan's weekly Seeker rank. "all": everyone. */
  scope: 'seeker' | 'all'
  /** Week bounds, ms epoch (IST week). */
  weekStart: number
  weekEnd: number
  players: number
  entries: PredictLeaderboardEntry[]
  /** The signed-in user's entry, also when outside the top 50; null when signed out or with no points. */
  me: PredictLeaderboardEntry | null
}

/** Practice mode (paper trading): real Jupiter quotes and CoinGecko prices, practice money. */
export interface PracticePosition {
  mint: string
  symbol: string
  tokens: number
  costUsd: number
  priceUsd: number | null
  valueUsd: number | null
  pnlUsd: number | null
  pnlPct: number | null
}

export interface PracticeTrade {
  at: number
  mint: string
  symbol: string
  side: 'buy' | 'sell'
  tokens: number
  usd: number
}

export interface PracticeResponse {
  startUsd: number
  cashUsd: number
  /** Cash plus positions at market price; null when a held token has no price right now. */
  totalUsd: number | null
  pnlUsd: number | null
  positions: PracticePosition[]
  /** Newest first. */
  trades: PracticeTrade[]
}

export interface PracticeFillResult {
  status: 'success'
  book: PracticeResponse
}

/** A transfer ready for the wallet to sign, with everything the receipt shows. */
export interface SendQuote {
  requestId: string
  /** Base64 transaction for the wallet to sign. */
  transaction: string
  from: string
  to: string
  /** The receiver's Pulse username, when they have one. */
  toHandle: string | null
  /** `SOL` or the token mint. */
  mint: string
  symbol: string
  /** Exact decimal text of what leaves the wallet. */
  amount: string
  /** Worth at CoinGecko's price, or null when there is no price. */
  amountUsd: number | null
  /** Network fee in SOL (base fee + priority fee), plus rent when a token account is created for the receiver. */
  networkFeeSol: number
  /** True when Pulse creates the receiver's token account (paid by the sender, about 0.002 SOL). */
  createsAccount: boolean
  /** True when this wallet never sent to this address through Pulse. */
  firstTime: boolean
  /** An address you sent to before that this one imitates (address poisoning), or null. */
  lookAlike: string | null
  /** Plain-words notes, e.g. a token that takes a transfer fee. */
  notes: string[]
  memo: string | null
  expiresAt: number
}

export interface SendResult {
  status: 'success' | 'failed' | 'unknown'
  signature: string | null
  message: string | null
}

export interface SendContact {
  wallet: string
  handle: string | null
  lastAt: number
}

export type HistoryKind =
  'buy' | 'sell' | 'sent' | 'received' | 'paid' | 'perp' | 'versus' | 'stake' | 'claim' | 'faucet' | 'other'

export interface HistoryItem {
  id: string
  kind: HistoryKind
  at: number
  /** Short line, e.g. "Bought BONK", "Sent 1.5 SOL to zack@pulse", "Staked $10 on JUP". */
  title: string
  /** Secondary line with counterparty, market name, or decoded on-chain summary. */
  subtitle?: string | null
  /** Formatted token delta when known, e.g. "+0.25 SOL", "−10 Test USDC". */
  tokenAmount?: string | null
  /** USD worth at the time, when Pulse knows it. */
  usd: number | null
  /** Solana network fee in SOL (from meta.fee), when known. */
  feeSol?: number | null
  /** Solana network fee in USD, when known. */
  feeUsd?: number | null
  /** Which Solana cluster the signature lives on (defaults to mainnet). */
  cluster?: 'mainnet' | 'devnet'
  signature: string | null
  /** False when the chain marked the transaction failed. */
  ok: boolean
}

export interface HistoryResponse {
  items: HistoryItem[]
  /** True when on-chain activity outside Pulse could not be read this time. */
  chainMissing: boolean
}

export type ShadowMethod = 'market' | 'limit' | 'split'

/** One real swap priced three ways against the CoinGecko price at the moment it was confirmed (USD). */
export interface ShadowReport {
  id: string
  at: number
  symbol: string
  mint: string
  side: 'buy' | 'sell'
  usd: number
  signature: string | null
  /** False until the 15-minute window has closed and every step is in. */
  done: boolean
  /** When the report should be complete (ms). */
  readyAt: number
  arrivalPriceUsd: number
  limitPriceUsd: number
  /** Positive = paid more than the arrival price was worth. */
  marketCostUsd: number
  limit: { status: 'filled' | 'not_filled' | 'unknown' | 'pending'; costUsd: number | null }
  split: { status: 'done' | 'missed' | 'pending'; costUsd: number | null }
  best: ShadowMethod | null
  savingUsd: number | null
}

export interface ShadowResponse {
  reports: ShadowReport[]
  /** Trades scored so far and how many are needed before advice is given. */
  scored: number
  needed: number
  /** The method that would have cost least on your trades, once there are enough of them. */
  method: ShadowMethod | null
  medianSavingUsd: number | null
  limitFillPct: number | null
}

// ---- Perps (Phoenix) ----

export type PerpMode = 'protect' | 'smart' | 'pro'
export type PerpSide = 'long' | 'short'

export interface PerpMarketView {
  symbol: string
  /** CoinGecko logo for the coin, or null when none was found. */
  imageUrl: string | null
  name: string
  status: string
  markPrice: number
  change24hPct: number | null
  volume24hUsd: number
  openInterestUsd: number
  /** Funding per interval as a fraction (0.0001 = 0.01%); positive means longs pay shorts. Null when unknown. */
  fundingPerInterval: number | null
  fundingIntervalHours: number
  takerFee: number
  makerFee: number
  maxLeverage: number
  maintenancePct: number
  isolatedOnly: boolean
}

export interface PerpMarketsResponse {
  markets: PerpMarketView[]
  modes: Record<PerpMode, { label: string; maxLeverage: number | null; stopRequired: boolean }>
  confirmLeverage: number
  minMarginUsd: number
  maxMarginUsd: number
  updatedAt: string
}

export interface PerpFundingView {
  /** Funding per day at the last settled rate, in USD; positive = you pay. */
  dailyUsd: number
  pctOfMarginPerDay: number | null
  against: boolean
  /** True when it crosses your mode's alert line. */
  alert: boolean
}

export interface PerpOrderView {
  symbol: string
  side: PerpSide
  priceUsd: number
  size: number
  subaccountIndex: number
}

export interface PerpPrefsView {
  feeBudgetUsd: number | null
  execution: 'market' | 'limit'
  budgets: number[]
}

export interface PerpFundingEstimate {
  /** Signed USD for 8h hold: positive means you pay, negative means you receive (estimate). */
  cost8hUsd: number
  /** Signed USD for 24h hold (estimate). */
  cost24hUsd: number
  direction: 'pay' | 'receive' | 'flat'
  /** Projected 24h funding rate in percent (e.g. 0.03 = 0.03%/day). */
  rate24hPct: number
}

export interface PerpBookLevel {
  price: number
  size: number
  cumSize: number
}

export interface PerpRecentTrade {
  at: number
  price: number
  size: number
}

export interface PerpBookResponse {
  symbol: string
  mid: number | null
  spreadPct: number | null
  bids: PerpBookLevel[]
  asks: PerpBookLevel[]
  trades: PerpRecentTrade[]
  updatedAt: string
  stale: boolean
}

export interface PerpPositionView {
  symbol: string
  side: PerpSide
  size: number
  entryPrice: number
  markPrice: number | null
  pnlUsd: number | null
  liquidationPrice: number | null
  takeProfit: number | null
  stopLoss: number | null
  subaccountIndex: number
  marginUsd: number | null
  funding: PerpFundingView | null
  fundingEstimate?: PerpFundingEstimate | null
}

export interface PerpAccountResponse {
  registered: boolean
  /** USDC in the Phoenix account that is free to fund a new position or withdraw. */
  freeUsd: number | null
  positions: PerpPositionView[]
  orders: PerpOrderView[]
  walletUsdc: number | null
  /** Phoenix fees on your perps trades this month (IST): from your verified fills, estimated where not yet verified. */
  feesThisMonthUsd: number
  prefs: PerpPrefsView
}

export interface PerpTxResponse {
  requestId: string
  transaction: string
}

/**
 * Risk-first sizing of a perp order: the position that loses about `plannedLossUsd` if the stop-loss fills at its price.
 * "Planned" because funding, slippage past the stop and a gap through it are not included, and a stop-loss cannot
 * guarantee a maximum loss.
 */
export interface PerpRiskPlan {
  side: PerpSide
  mode: PerpMode
  execution: 'market' | 'limit'
  /** Price the sizing starts from: the live mark for a market order, the resting price for a limit order. */
  entryPrice: number
  stopLoss: number
  takeProfit: number | null
  stopPct: number
  targetPct: number | null
  /** Base units, rounded down to Phoenix's smallest size step. */
  quantity: number
  notionalUsd: number
  marginUsd: number
  /** Notional over margin. The lowest leverage that fits the available collateral. */
  leverage: number
  /** The mode and market limit on leverage. */
  leverageCap: number
  /** What the person asked to risk. */
  plannedLossUsd: number
  /** Estimated loss if the stop fills at its price, including the entry and exit fees. */
  lossAtStopUsd: number
  /** Estimated gain if the target fills at its price, after the entry and exit fees. Null with no target. */
  profitAtTargetUsd: number | null
  entryFeeUsd: number
  /** Taker fee on the stop-loss exit. */
  exitFeeUsd: number
  grossRR: number | null
  netRR: number | null
  /** Estimated from the market's maintenance factor; Phoenix's own estimate replaces it when the order is built. */
  liquidationPrice: number
  /** Gap between the stop and the estimated liquidation price, as a share of the entry price. */
  stopToLiquidationPct: number
  freeCollateralUsd: number | null
}

export type PerpRiskPreview = {
  symbol: string
  markPrice: number
  /** When the request carried `compareTo`: whether the entry price moved enough since then to change the risk. Null otherwise. */
  drifted: boolean | null
} & (
  | { ok: true; plan: PerpRiskPlan }
  | {
      ok: false
      code: string
      message: string
      /** The largest planned loss that would fit right now, when that can be worked out. */
      maxPlannedLossUsd: number | null
    }
)

export interface PerpOpenQuote extends PerpTxResponse {
  symbol: string
  side: PerpSide
  mode: PerpMode
  marginUsd: number
  leverage: number
  notionalUsd: number
  markPrice: number
  worstPrice: number | null
  liquidationPrice: number | null
  takeProfit: number | null
  stopLoss: number | null
  feeUsd: number
  fundingPerInterval: number | null
  fundingIntervalHours: number
  /** True when the app must ask a second time before signing. */
  secondConfirm: boolean
  expiresAt: number
  /** 'market' fills now; 'limit' rests post-only at `limitPrice` until it fills or you cancel it. */
  execution: 'market' | 'limit'
  limitPrice: number | null
  /** Smart mode: shown before signing when this order takes the month's fees over budget. */
  feeBudgetWarning: string | null
  /** True when Shadow Trade recorded the arrival book for this order. */
  shadowed: boolean
  /** Set for a Risk-first order: the sizing it was built from, recalculated on fresh prices. */
  risk: PerpRiskPlan | null
}

export interface PerpSubmitResult {
  status: 'success' | 'failed' | 'unknown'
  signature: string | null
  message: string | null
  /** For deposits and withdrawals: true when Phoenix's balance moved by the amount, false when not (yet), else null. */
  reconciled?: boolean | null
}

export interface PracticePerpView {
  id: string
  symbol: string
  side: PerpSide
  size: number
  entry: number
  marginUsd: number
  leverage: number
  liquidation: number
  takeProfit: number | null
  stopLoss: number | null
  openedAt: number
  markPrice: number | null
  pnlUsd: number | null
  /** Funding paid so far (positive) or received (negative), from Phoenix's settled rates. */
  fundingUsd: number
  /** True when an interval passed without a Phoenix rate, so funding is incomplete. */
  fundingGap: boolean
}

export interface PracticePerpsResponse {
  cashUsd: number
  positions: PracticePerpView[]
  closed: { id: string; symbol: string; side: PerpSide; at: number; pnlUsd: number; reason: string }[]
}

/** Token logos by mint, from CoinGecko. Null when CoinGecko has none. */
export interface TokenImagesResponse {
  images: Record<string, string | null>
}

/** One row of the Explore list: a market category and its 24-hour trading volume in USD (null when unknown). */
export interface ExploreItem {
  id: FeedTab | 'perps'
  label: string
  volume24hUsd: number | null
}

export interface ExploreResponse {
  groups: { title: string; items: ExploreItem[] }[]
  updatedAt: string
}

export interface PerpMethodView {
  costUsd: number | null
  markout1mUsd: number | null
  markout5mUsd: number | null
  adjustedUsd: number | null
  note: string | null
}

/** One real perp market order compared with three other ways of filling it (USD, against the arrival mid). */
export interface PerpShadowReport {
  id: string
  at: number
  symbol: string
  kind: 'open' | 'close'
  side: 'buy' | 'sell'
  size: number
  arrivalMid: number
  signature: string
  done: boolean
  verified: boolean
  actual: PerpMethodView
  immediate: PerpMethodView
  makerFirst: PerpMethodView & { status: 'full' | 'partial' | 'none' | null }
  split: PerpMethodView
}

export interface PerpShadowResponse {
  reports: PerpShadowReport[]
  verified: number
  needed: number
  method: 'immediate' | 'maker_first' | 'split' | null
  medianSavingUsd: number | null
  rangeUsd: [number, number] | null
  makerFullPct: number | null
  reason: string | null
}

/** One YES/NO market inside a global event (prices are dollars per contract, 0–1; a contract pays $1 if right). */
export interface GlobalMarket {
  id: string
  title: string
  status: 'open' | 'closed' | 'cancelled'
  result: 'yes' | 'no' | null
  /** Cost to buy one YES / NO contract now; also the implied probability. Null when there is no quote. */
  yesBuy: number | null
  noBuy: number | null
  /** What one YES / NO contract sells for now (early cash-out). */
  yesSell: number | null
  noSell: number | null
  volumeUsd: number | null
  closeTime: number | null
  resolveAt: number | null
  rules: string | null
  imageUrl: string | null
}

export interface GlobalEvent {
  id: string
  title: string
  subtitle: string | null
  category: string | null
  subcategory: string | null
  imageUrl: string | null
  isLive: boolean
  closeTime: number | null
  volumeUsd: number | null
  rulesUrl: string | null
  markets: GlobalMarket[]
}

export type GlobalFilter = 'trending' | 'live' | 'new'

export interface GlobalEventsResponse {
  events: GlobalEvent[]
  updatedAt: number
}

export interface PracticePredictionView {
  id: string
  eventId: string
  marketId: string
  eventTitle: string
  marketTitle: string
  side: 'yes' | 'no'
  contracts: number
  costUsd: number
  /** Live price one contract sells for now; null when the market has no bid. */
  markPrice: number | null
  valueUsd: number | null
  pnlUsd: number | null
  /** What it pays if right: $1 per contract. */
  maxPayoutUsd: number
  status: 'open' | 'closed' | 'cancelled'
  closeTime: number | null
  openedAt: number
}

export interface PracticePredictionCloseView {
  id: string
  eventTitle: string
  marketTitle: string
  side: 'yes' | 'no'
  costUsd: number
  proceedsUsd: number
  reason: 'sold' | 'won' | 'lost' | 'refunded'
  at: number
}

export interface PracticePredictResponse {
  cashUsd: number
  positions: PracticePredictionView[]
  closes: PracticePredictionCloseView[]
}

/** Pulse Exclusive (Layer 2) parimutuel markets, read from the pulse_markets program. */
export interface PulseOutcomeView {
  index: number
  label: string
  totalUsd: number
  /** Share of the pool on this outcome (0–1). */
  share: number
  /** What $1 on this outcome pays back if it wins, at the current pool (after the fee). Null when empty. */
  payoutPerDollar: number | null
}

export type PulsePhase = 'open' | 'locked' | 'settling' | 'disputed' | 'resolved' | 'voided'

export interface PulseMarketView {
  id: string
  question: string
  kind: 'battle' | 'target' | 'manual'
  outcomes: PulseOutcomeView[]
  totalUsd: number
  phase: PulsePhase
  lockTs: number
  endTs: number
  winner: number | null
  proposed: number | null
  disputeEnd: number | null
  feeBps: number
  symbols: string[]
  /** False when the stored words do not match the on-chain hash; the app then hides the market. */
  verified: boolean
}

export interface PulsePositionView {
  marketId: string
  question: string
  outcome: number
  outcomeLabel: string
  stakeUsd: number
  /** won → claimable payout; refund → stake back; lost → 0; open → payout if it wins at the current pool. */
  state: 'open' | 'won' | 'lost' | 'refund' | 'paid'
  amountUsd: number
}

export interface PulseMarketsResponse {
  live: boolean
  cluster: 'devnet' | 'mainnet'
  markets: PulseMarketView[]
}

export interface PulsePositionsResponse {
  positions: PulsePositionView[]
}

export interface PulseBalanceResponse {
  cluster: 'devnet' | 'mainnet'
  testUsdc: number
  devnetSol: number
  faucetAvailable: boolean
  cooldownSec: number
  minStakeUsd: number
  maxStakeUsd: number
}

export interface PulseFaucetResponse {
  mintedUsd: number
  solSent: number
  testUsdc: number
  devnetSol: number
  signature: string
  explorerUrl: string
}

export type NewsTab = 'all' | 'solana' | 'markets'

export interface NewsItem {
  id: string
  title: string
  source: string
  category: 'solana' | 'markets'
  url: string
  imageUrl: string | null
  publishedAt: string
}

export interface NewsResponse {
  tab: NewsTab
  items: NewsItem[]
  updatedAt: string
}

// ---- Trade Lens ----

export type LensSide = 'long' | 'short'
export type LensVenue = 'perp' | 'spot'
export type LensLifecycleStatus =
  'waiting_for_entry' | 'valid_entry' | 'late_drifted' | 'already_played_out' | 'incomplete'
export type LensDecision =
  | 'skipped'
  | 'practice'
  | 'limit'
  | 'executed'
  | 'prepared'
  | 'submitted'
  | 'confirmed'
  | 'cancelled'
  | 'failed'
  | 'unknown'
  | 'legacy'

/** Unified execution receipt states across Swap, Perps, Lens, and Versus (Phase 0.7). */
export type ReceiptState = 'prepared' | 'signing' | 'submitted' | 'confirmed' | 'cancelled' | 'failed' | 'unknown'

export interface LensDraftView {
  rawText?: string
  symbolOrMint: string
  side: LensSide
  entry: number | [number, number] | null
  targets: number[]
  activeTargetIndex: number
  stopLoss: number | null
  callerLeverage: number | null
  signalTimestampMs: number | null
  sourceTag: string | null
  parseConfidence: 'high' | 'medium' | 'low'
}

export interface LensParseResponse {
  draft: LensDraftView
  method: 'deterministic' | 'vision'
  warnings: string[]
}

export interface LensAssetInfo {
  symbol: string
  name: string
  mint: string | null
  perpSymbol: string | null
  imageUrl: string | null
  priceUsd: number
  updatedAt: string
  availableVenues: LensVenue[]
  activeVenue: LensVenue
}

export interface LensOnChainTruth {
  safetyLabel: SafetyLabel | null
  safetyReason: string | null
  liquidityUsd: number | null
  estimatedExitSlippagePct: number | null
  smartHolders: number | null
  smartMoneyNote: string | null
}

export interface LensSizeView {
  ok: boolean
  reason: string | null
  effectiveRiskUsd: number
  cappedByDailyLimit: boolean
  notionalUsd: number | null
  quantity: number | null
  marginUsd: number | null
  safeLeverage: number | null
  liquidationUsd: number | null
  leverageWarning: string | null
  expectedLossAtSlUsd: number | null
  expectedGainAtTpUsd: number | null
  /** Cost to enter this position (USD). Included in the loss at SL and deducted from the gain at TP. */
  entryCostUsd: number | null
  /** Cost to exit this position (USD). Same treatment. */
  exitCostUsd: number | null
  /** 'known': a buy quote for this size, or the venue's fee rate, for a trade made now. 'estimated': a resting limit that fills later. */
  entryCostKind: 'known' | 'estimated' | null
  /** Where the costs come from: Jupiter quotes (price impact and fees together) or Phoenix's taker fee rate (fees only, no slippage). */
  costSource: 'jupiter_quote' | 'phoenix_fee' | null
  /** Why costs are missing or partial, shown instead of a net figure. */
  costsNote: string | null
  /** Reward : risk after both costs; math.currentRR / originalRR are the gross figures. Null when costs are unknown. */
  netRR: number | null
}

export interface LensPlanTarget {
  price: number
  splitPct: number
}

/** Canonical Trade Lens plan object v2 (L1). */
export interface LensPlanV2 {
  version: 2
  instrument: string
  mint: string | null
  perpSymbol: string | null
  venue: LensVenue
  side: LensSide
  entryType: 'market' | 'limit' | 'band'
  entryBand: [number, number] | null
  expiresAt: number
  stopLoss: number | null
  targets: LensPlanTarget[]
  riskBudgetUsd: number
  quantity: number | null
  notionalUsd: number | null
  leverage: number | null
  signalTimestampMs: number | null
}

export type LensCheckStatus = 'pass' | 'warn' | 'fail'
export type LensPlanGrade = 'A' | 'B' | 'C' | 'D'

export interface LensCheckItem {
  id:
    | 'geometry'
    | 'net_rr'
    | 'drift'
    | 'liquidity_vs_size'
    | 'exit_slippage'
    | 'stop_vs_liq'
    | 'safety_label'
    | 'smart_money'
    | 'funding'
    | 'freshness'
  label: string
  status: LensCheckStatus
  valueText: string
  detail: string
}

/** Pure rule-based Plan Check verdict (L2). Any `fail` blocks Trade now; AI never decides. */
export interface LensPlanCheck {
  grade: LensPlanGrade
  checks: LensCheckItem[]
  tradeNowBlocked: boolean
  blockReason: string | null
}

/** Watch-entry subscription (L4): notifies once when price enters band and plan still passes. */
export interface LensEntryWatch {
  id: string
  user: string
  symbol: string
  mint: string | null
  perpSymbol: string | null
  side: LensSide
  entryLow: number
  entryHigh: number
  expiresAt: number
  createdAt: number
  firedAt: number | null
  active: boolean
  draft: LensDraftView
  riskBudgetUsd: number
}

export interface LensApproveResponse {
  ok: boolean
  driftExceeded: boolean
  changes: string[]
  freshEvaluation: LensEvaluateResponse
}

export interface LensEvaluateResponse {
  draft: LensDraftView
  asset: LensAssetInfo
  math: {
    entryBand: [number, number] | null
    entryRef: number | null
    activeTarget: number | null
    validGeometry: boolean
    geometryError: string | null
    originalRR: number | null
    currentRR: number | null
    driftPct: number | null
    driftTone: 'green' | 'amber' | 'red' | null
  }
  lifecycle: {
    status: LensLifecycleStatus
    headline: string
    reason: string
    playedOutHit: 'tp' | 'sl' | null
    playedOutAtMs: number | null
    canLimitAtOriginalEntry: boolean
  }
  marketSizing: LensSizeView
  limitSizing: LensSizeView | null
  onChain: LensOnChainTruth
  plan?: LensPlanV2
  planCheck?: LensPlanCheck
  fundingEstimate?: PerpFundingEstimate | null
}

export interface LensShadowLeg {
  state: 'pending' | 'tp' | 'sl' | 'expired' | 'not_triggered'
  entryUsd: number | null
  exitUsd: number | null
  pnlUsd: number | null
  /** When the candle that hit TP or SL opened (ms). Absent on older entries. */
  atMs?: number | null
  /** True when TP and SL were both crossed inside the same 1-minute candle: the order is unknown and SL is assumed. */
  ambiguous?: boolean
}

/** What a tracked setup did since the user saw it (Skip & Track). Measured from the price at import. */
export interface LensTrackStats {
  /** Best move in the trade's favour, in % of the import price. */
  maxFavorablePct: number
  /** Worst move against the trade, in % of the import price (a positive number). */
  maxAdversePct: number
  lastPriceUsd: number | null
  /** What the sized position would have made or lost from price alone (gross, before any cost): live while watching, final once TP/SL/48h is reached. */
  hypotheticalUsd: number | null
  /** The same after the entry and exit costs estimated when the setup was saved. Null when no costs were known. */
  hypotheticalNetUsd: number | null
  /** 'estimated_net' when costs were known (the exit part is always an estimate); otherwise only the gross figure exists. */
  pnlBasis: 'gross' | 'estimated_net'
  hypotheticalFinal: boolean
  updatedAt: number
}

export interface LensJournalEntry {
  id: string
  createdAt: number
  resolvedAt: number | null
  decision: LensDecision
  venue: LensVenue
  symbol: string
  mint: string | null
  perpSymbol: string | null
  draft: LensDraftView
  arrivalPriceUsd: number
  originalRR: number | null
  arrivalRR: number | null
  wasLateAtImport: boolean
  riskBudgetUsd: number
  notionalUsd: number | null
  txSignature: string | null
  practiceId: string | null
  callerPlan: LensShadowLeg
  arrivalPlan: LensShadowLeg
  userOutcomeNote: string | null
  savedBySkipUsd: number | null
  notified: boolean
  /** Live and final stats for the tracking window. Absent on entries saved before tracking existed. */
  track?: LensTrackStats | null
  /** Entry + exit cost estimated when the setup was saved (USD). Null when costs were unknown. */
  estimatedCostsUsd?: number | null
  /** Progress of the 1-minute candle scan, so each tick only reads candles it has not seen. */
  scan?: LensScanState | null
  /** J1: Actual reconciled fill prices and realized outcome in USD and R-multiples. */
  actualEntryUsd?: number | null
  actualExitUsd?: number | null
  reconciledPnlUsd?: number | null
  reconciledR?: number | null
}

export interface LensScanState {
  /** Open time (unix seconds) of the last closed 1-minute candle that has been checked. */
  checkpointSec: number
  /** Whether the caller's entry zone has been touched (a resting limit only starts counting once it is). */
  callerActive: boolean
  /** True when some of the window could not be fetched, so a hit may have been missed. */
  partial: boolean
}

export interface LensCallerScore {
  sourceTag: string
  importedCount: number
  resolvedCount: number
  lateSharePct: number
  medianImportRR: number | null
  /** Null until at least 5 setups from this caller have resolved. */
  winPct: number | null
  /** J2: Expectancy in R-multiples (null until at least 5 resolved setups). */
  expectancyR?: number | null
}

/** J3: Weekly discipline coach report. */
export interface WeeklyDisciplineReport {
  weekStartIso: string
  totalSetups: number
  followedCount: number
  skippedCount: number
  practiceCount: number
  savedBySkipUsd: number
  avgR: number | null
  disciplineScore: number
  optOut: boolean
}

/** H1: Daily portfolio value snapshot for time-series chart. */
export interface PortfolioSnapshot {
  day: string
  totalValueUsd: number
  at: number
}

export interface PortfolioHistoryResponse {
  address: string
  points: PortfolioSnapshot[]
}

/** H3: Unified reconciliation state across swaps, exits, perps, and Versus. */
export type ReconcileVenue = 'swap' | 'exit' | 'perp' | 'versus'
export type ReconcileStatus = 'matched' | 'manual_change' | 'pending' | 'unknown' | 'mismatch'

export interface ReconcileRecord {
  id: string
  venue: ReconcileVenue
  instrumentKey: string
  intendedSummary: string
  actualSummary: string | null
  status: ReconcileStatus
  manualChangeDetected: boolean
  blocksConflictingActions: boolean
  updatedAt: number
}

export interface LensJournalResponse {
  entries: LensJournalEntry[]
  callers: LensCallerScore[]
  summary: {
    totalImported: number
    skippedSavedUsd: number
    activeCount: number
  }
}

export interface LensShareSnapshot {
  id: string
  createdAt: number
  priceAtShareUsd: number
  symbol: string
  creatorHandle: string | null
  draft: LensDraftView
  deepLink: string
}

export interface LensShareDetailResponse {
  snapshot: LensShareSnapshot
  evaluation: LensEvaluateResponse
}

export type WatchTargetKind = 'perp' | 'practice_perp' | 'spot' | 'practice_spot' | 'lens_track'
export type WatchDurationMin = 15 | 60 | 240
export type WatchStatus = 'active' | 'stopped' | 'expired' | 'closed'
export type WatchUrgency = 'normal' | 'warning' | 'critical' | 'resolved'

export interface WatchTarget {
  kind: WatchTargetKind
  targetId: string
  symbol: string
  mint: string | null
  perpSymbol: string | null
  side: 'long' | 'short' | 'spot'
  entryPrice: number | null
  quantity: number | null
  marginUsd: number | null
  leverage: number | null
  stopLoss: number | null
  takeProfit: number | null
  liquidationPrice: number | null
  trailPct?: number | null
  fundingPaidUsd?: number | null
  fundingDailyUsd?: number | null
  fundingAlert?: boolean
  subtitle?: string | null
}

export interface WatchSnapshot {
  markPrice: number | null
  pnlUsd: number | null
  pnlPct: number | null
  slDistancePct: number | null
  tpDistancePct: number | null
  liqDistancePct: number | null
  nearSl: boolean
  nearTp: boolean
  nearLiq: boolean
  fundingWarning: string | null
  progressPct: number
  urgency: WatchUrgency
  title: string
  body: string
  shortBadge: string
  evaluatedAt: number
}

export interface WatchSession {
  id: string
  target: WatchTarget
  durationMin: WatchDurationMin
  startedAt: number
  expiresAt: number
  status: WatchStatus
  snapshot: WatchSnapshot
}

export interface WatchCandidate {
  target: WatchTarget
  snapshot: WatchSnapshot
  activeWatchId: string | null
}

export interface WatchResponse {
  active: WatchSession[]
  recent: WatchSession[]
  candidates: WatchCandidate[]
  durationsMin: WatchDurationMin[]
  maxActive: number
  updatedAt: number
}

/** Versus Sandbox (demo only): shapes relayed from the local harness. Test funds in a local VM, never mainnet. */
export type VersusSymbol = 'SOL' | 'ETH' | 'BTC'
export type VersusScenario = 'success' | 'low_depth' | 'guard_bound'

export interface VersusLegQuote {
  symbol: VersusSymbol
  side: 'buy' | 'sell'
  baseLots: number
  units: number
  expectedAvgPriceUsd: number
  expectedNotionalUsd: number
  limitPriceUsd: number
  limitTicks: number
  estimatedFeeUsd: number
  subaccount: number
}

export interface VersusQuote {
  quoteId: string
  operation: 'open' | 'close'
  longSymbol: VersusSymbol
  shortSymbol: VersusSymbol
  marginUsdPerLeg: number
  leverage: number
  legs: [VersusLegQuote, VersusLegQuote]
  expectedRatio: number
  ratioBound: number
  ratioBoundE9: number
  ratioRule: string
  expectedResidualUsd: number
  residualCapUsd: number
  residualCapQuoteLots: number
  slippageBps: number
  expirySlot: number
  expiresAtMs: number
  stateVersion: number
  simulatedComputeUnits: number
  txBytes: number
  feesNote: string
  priceSource: string
}

export interface VersusLegFill {
  leg: 'A' | 'B'
  symbol: VersusSymbol
  side: 'buy' | 'sell'
  baseLots: number
  quoteLots: number
  units: number
  avgPriceUsd: number
  notionalUsd: number
}

export interface VersusLegSnapshot {
  symbol: VersusSymbol
  subaccount: number
  traderAccount: string
  baseLots: number
  units: number
  collateralUsd: number
  unrealizedPnlUsd: number
}

export interface VersusReceipt {
  runId: string
  kind: 'open' | 'close'
  sessionId: string
  atMs: number
  environment: 'sandbox'
  localOnlyNote: string
  gitSha: string
  fixtureHash: string
  guardProgram: string
  guardSha256: string
  scenario: VersusScenario
  /** pass = Guard PASS and both legs committed; rejected = Guard refused after both legs; failed = venue or VM error. */
  status: 'pass' | 'rejected' | 'failed'
  errorCode: number | null
  errorName: string | null
  errorDetail: string | null
  nonce: number
  expirySlot: number
  slot: number
  signature: string
  computeUnits: number
  feeLamports: number
  txBytes: number
  intent: {
    version: number
    operation: 'open' | 'close'
    longSymbol: VersusSymbol
    shortSymbol: VersusSymbol
    lotsA: number
    lotsB: number
    limitTicksA: number
    limitTicksB: number
    ratioBoundE9: number
    residualCapQuoteLots: number
  }
  fills: VersusLegFill[]
  executedRatio: number | null
  executedResidualUsd: number | null
  firstLegInvoked: boolean
  secondLegInvoked: boolean
  before: VersusLegSnapshot[]
  after: VersusLegSnapshot[]
  positionsUnchanged: boolean
  collateralChangeUsd: number
  /** Taker fees actually collected per leg in this transaction (from each orderbook's fee counter). */
  takerFeesUsd: (number | null)[]
  logs: string[]
}

export interface VersusOpenPair {
  longSymbol: VersusSymbol
  shortSymbol: VersusSymbol
  lotsA: number
  lotsB: number
  marginUsdPerLeg: number
  leverage: number
  entryRatio: number
  entryRunId: string
}

export interface VersusSession {
  sessionId: string
  environment: 'sandbox'
  createdAtMs: number
  prices: Record<VersusSymbol, number>
  pricesControlled: boolean
  priceSource: string
  scenario: VersusScenario
  scenarios: string[]
  stateVersion: number
  openPair: VersusOpenPair | null
  live: VersusLegSnapshot[] | null
  receipts: number
  wallet: string
  walletNote: string
}

export interface VersusEvidence {
  environment: 'sandbox'
  sessionId: string
  fixtureHash: string
  riseSdkCommit: string
  receipts: VersusReceipt[]
}

/** Live Mainnet Versus: real Phoenix Eternal + on-chain Spread Guard program. */
export type VersusRange = '1h' | '1d' | '7d' | '30d'

export interface VersusMarketInfo {
  symbol: string
  name: string
  imageUrl: string | null
  markPrice: number
  change24hPct: number | null
  baseLotsDecimals: number
  tickSize: number
  takerFee: number
  maxLeverage: number
  assetId: number
  minLotUsd: number
}

export interface VersusLiveMarketsResponse {
  guardProgramId: string
  guardDeployed: boolean
  pilotMinMarginPerLegUsd: number
  pilotMaxMarginPerLegUsd: number
  pilotMaxLeverage: number
  subaccounts: [number, number]
  markets: VersusMarketInfo[]
}

export interface VersusChartResponse {
  longSymbol: string
  shortSymbol: string
  range: VersusRange
  currentRatio: number
  ratioChangePct: number | null
  longPrice: number
  shortPrice: number
  longChangePct: number | null
  shortChangePct: number | null
  ratioPoints: [number, number][]
  perfPoints: [number, number][]
  source: string
}

export interface VersusLiveOpenPair {
  longSymbol: string
  shortSymbol: string
  longSubaccount: number
  shortSubaccount: number
  longLots: number
  shortLots: number
  longUnits: number
  shortUnits: number
  longEntryPrice: number
  shortEntryPrice: number
  longMarkPrice: number
  shortMarkPrice: number
  longPnlUsd: number
  shortPnlUsd: number
  longPnlPct: number
  shortPnlPct: number
  longMarginUsd: number
  shortMarginUsd: number
  totalCollateralUsd: number
  totalPnlUsd: number
  totalPnlPct: number
  entryRatio: number
  currentRatio: number
  estimatedFeesUsd: number
  entrySignature: string | null
}

export interface VersusLiveLegQuote {
  symbol: string
  side: 'buy' | 'sell'
  baseLots: number
  units: number
  expectedAvgPriceUsd: number
  expectedNotionalUsd: number
  limitPriceUsd: number
  limitTicks: number
  estimatedFeeUsd: number
  subaccount: number
}

export interface VersusLiveQuote {
  quoteId: string
  operation: 'open' | 'close'
  longSymbol: string
  shortSymbol: string
  totalCollateralUsd: number
  marginUsdPerLeg: number
  leverage: number
  grossNotionalUsd: number
  legs: [VersusLiveLegQuote, VersusLiveLegQuote]
  expectedRatio: number
  ratioBound: number
  ratioBoundE9: number
  expectedResidualUsd: number
  residualCapUsd: number
  residualCapQuoteLots: number
  estimatedTotalFeesUsd: number
  slippageBps: number
  tightBoundTest: boolean
  expiresAtMs: number
  guardProgramId: string
  priceSource: string
}

export interface VersusLiveTxResponse {
  requestId: string
  transaction: string
  quoteId: string
  simulatedComputeUnits: number | null
  txBytes: number
  warning: string | null
}

export interface VersusLiveReceipt {
  kind: 'open' | 'close'
  atMs: number
  environment: 'mainnet'
  guardProgram: string
  status: 'pass' | 'rejected' | 'failed'
  errorCode: number | null
  errorName: string | null
  errorDetail: string | null
  signature: string | null
  solscanUrl: string | null
  longSymbol: string
  shortSymbol: string
  executedRatio: number | null
  approvedRatioBound: number
  computeUnits: number | null
  estimatedFeesUsd: number
  before: { symbol: string; units: number }[]
  after: { symbol: string; units: number }[]
  positionsUnchanged: boolean
  logs: string[]
}

export interface VersusLiveStateResponse {
  wallet: string
  registered: boolean
  subaccountsReady: boolean
  missingSubaccounts: number[]
  freeUsd: number
  guardProgramId: string
  guardDeployed: boolean
  openPair: VersusLiveOpenPair | null
  lastReceipt: VersusLiveReceipt | null
}
