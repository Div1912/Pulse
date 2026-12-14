import {
  baseUnitsToBaseLotsWithMarketParams,
  MarginType,
  ticksToUsdWithMarketParams,
  usdToQuoteLots,
  createPhoenixClient,
  priceUsdToTicksWithMarketParams,
  Side,
  symbol as toSymbol,
  type ExchangeMarketConfig,
  type InstructionsWithAccountsAndData,
  type LatestMarketStatsResponse,
  type TraderStateSnapshotResponse,
} from '@ellipsis-labs/rise'
import { address, type Instruction } from '@solana/kit'

import { env } from '../env'
import { minuteWindows } from '../rules/lens-candles'
import { fillFromLots, type PerpSide } from '../rules/perps'
import { compileForWallet, requiredSigners, simulateUnsigned } from './transfer-build'

/**
 * Phoenix perps through Ellipsis Labs' Rise SDK. Pulse only reads public data and builds unsigned transactions for
 * the person's own wallet; Phoenix's API co-signs a first-time registration as onboarder. Pulse holds no key.
 */
const client = createPhoenixClient({ apiUrl: 'https://perp-api.phoenix.trade', rpcUrl: env.solanaRpc, ws: false })

/**
 * USD → Phoenix quote lots with the SDK's own converter (the SDK documents `transferAmount` as "quote collateral, in
 * quote lots" and deposits in the token's smallest unit; both are 1,000,000 per dollar of USDC).
 */
export const quoteLotsOf = (usd: number) => usdToQuoteLots(usd.toFixed(6))

export interface PerpMarket {
  symbol: string
  name: string
  status: string
  markPrice: number
  change24hPct: number | null
  volume24hUsd: number
  openInterestUsd: number
  /**
   * Last settled funding per interval as a fraction of price (0.0001 = 0.01%): Phoenix's `fundingAmountPerUnit`
   * (USD per unit) divided by the mark price at that time. Positive: longs pay shorts. Null when Phoenix sent none.
   */
  fundingPerInterval: number | null
  fundingIntervalHours: number
  takerFee: number
  makerFee: number
  maxLeverage: number
  maintenancePct: number
  isolatedOnly: boolean
  tickSize: number
  baseLotsDecimals: number
}

let marketCache: { at: number; value: PerpMarket[] } | null = null

function toMarket(
  c: ExchangeMarketConfig,
  s: LatestMarketStatsResponse | undefined,
  funding: number | null,
): PerpMarket {
  const mark = s?.mark_price ?? 0
  const prev = s?.prev_day_mark_price ?? 0
  return {
    baseLotsDecimals: c.baseLotsDecimals,
    change24hPct: prev > 0 && mark > 0 ? ((mark - prev) / prev) * 100 : null,
    fundingIntervalHours: c.fundingIntervalSeconds / 3600,
    fundingPerInterval: funding,
    isolatedOnly: c.isolatedOnly,
    maintenancePct: c.riskFactors.maintenance,
    makerFee: c.makerFee,
    markPrice: mark,
    maxLeverage: Math.max(1, ...c.leverageTiers.map((t) => t.maxLeverage)),
    name: c.metadata?.name ?? c.displayName ?? c.symbol,
    openInterestUsd: (s?.open_interest ?? 0) * mark,
    status: c.marketStatus,
    symbol: c.symbol,
    takerFee: c.takerFee,
    tickSize: c.tickSize,
    volume24hUsd: s?.day_volume_usd ?? 0,
  }
}

/** Every Phoenix market with its live mark price and fees. Cached 20 s. */
export async function perpMarkets(): Promise<PerpMarket[]> {
  if (marketCache && Date.now() - marketCache.at < 20_000) return marketCache.value
  const [configs, stats, overview] = await Promise.all([
    client.api.exchange().getMarkets(),
    client.api.markets().getLatestMarketsStats(),
    client.api
      .funding()
      .getFundingOverview({ perMarketLimit: 1 })
      .catch(() => null),
  ])
  const bySymbol = new Map(stats.markets.map((m) => [m.symbol.toLowerCase(), m]))
  const fundingBySymbol = new Map<string, number>()
  for (const series of overview?.series ?? []) {
    const last = series.points.at(-1)
    const amount = Number(last?.fundingAmountPerUnit)
    const mark = Number(last?.markPrice)
    if (Number.isFinite(amount) && mark > 0) fundingBySymbol.set(series.symbol.toLowerCase(), amount / mark)
  }
  const value = configs
    .map((c) => toMarket(c, bySymbol.get(c.symbol.toLowerCase()), fundingBySymbol.get(c.symbol.toLowerCase()) ?? null))
    .filter((m) => m.markPrice > 0)
    .sort((a, b) => b.volume24hUsd - a.volume24hUsd)
  marketCache = { at: Date.now(), value }
  return value
}

export async function perpMarket(symbol: string): Promise<PerpMarket | null> {
  return (await perpMarkets()).find((m) => m.symbol.toLowerCase() === symbol.toLowerCase()) ?? null
}

export const traderState = (wallet: string): Promise<TraderStateSnapshotResponse> =>
  client.api.traders().getTraderStateSnapshot(wallet)

/** Kit instructions from the Rise SDK, as the plain `Instruction` the rest of the server compiles. */
const asInstructions = (ixs: readonly InstructionsWithAccountsAndData[]) => ixs as unknown as Instruction[]

/**
 * Every transaction Pulse hands to a wallet passes two checks first: the wallet is the only signer (plus Phoenix's
 * onboarder on a registration) and the RPC simulation succeeds. Otherwise nothing reaches the wallet.
 */
export async function safeForWallet(wallet: string, base64: string, extraSigner?: string): Promise<string> {
  const signers = requiredSigners(base64)
  const allowed = new Set([wallet, ...(extraSigner ? [extraSigner] : [])])
  if (signers[0] !== wallet || signers.some((s) => !allowed.has(s))) {
    throw new PhoenixInputError('Pulse stopped this transaction: it asks for a signature other than your wallet.')
  }
  // A registration cannot be simulated before Phoenix adds its co-signature, and it is checked by Phoenix itself.
  if (!extraSigner) {
    const problem = await simulateUnsigned(base64)
    if (problem) throw new PhoenixInputError(`Phoenix would reject this: ${problem}`)
  }
  return base64
}

// ---- Registration (first time only) ----

/** Unsigned registration with the person's wallet as fee payer; Phoenix co-signs it as onboarder when it is sent. */
export async function buildRegister(wallet: string): Promise<string> {
  const res = await client.api.exchange().buildRegisterIxs({ traderAuthority: wallet, txFeePayer: wallet })
  const instructions: Instruction[] = res.instructions.map((ix) => ({
    accounts: ix.keys.map((k) => ({
      address: address(k.pubkey),
      role: (k.isSigner ? 2 : 0) + (k.isWritable ? 1 : 0),
    })),
    data: Uint8Array.from(ix.data),
    programAddress: address(ix.programId),
  }))
  return safeForWallet(wallet, await compileForWallet(wallet, instructions), res.traderOnboarder)
}

/** Phoenix checks, co-signs, simulates and sends the registration. Returns its signature. */
export async function sendRegister(wallet: string, signedBase64: string): Promise<string> {
  const res = await client.api
    .exchange()
    .sendRegisterIxs({ transaction: signedBase64, traderAuthority: wallet, txFeePayer: wallet })
  return res.signature
}

// ---- Money in and out ----

export async function buildDeposit(wallet: string, usd: number): Promise<string> {
  const res = await client.ixs.buildDepositIxs({ amount: quoteLotsOf(usd), authority: address(wallet) as never })
  return safeForWallet(wallet, await compileForWallet(wallet, asInstructions(res.instructions)))
}

export async function buildWithdraw(wallet: string, usd: number): Promise<string> {
  const res = await client.ixs.buildWithdrawIxs({ amount: quoteLotsOf(usd), authority: address(wallet) as never })
  return safeForWallet(wallet, await compileForWallet(wallet, asInstructions(res.instructions)))
}

// ---- Orders ----

export interface OpenArgs {
  wallet: string
  market: PerpMarket
  side: PerpSide
  quantity: number
  marginUsd: number
  worstPrice: number
  takeProfit: number | null
  stopLoss: number | null
}

const tickParams = (m: PerpMarket) => ({ baseLotsDecimals: m.baseLotsDecimals, tickSize: m.tickSize })

/** Size in base lots, rounded down; throws when it rounds to nothing. */
export function lotsFor(m: PerpMarket, quantity: number): bigint {
  const lots = baseUnitsToBaseLotsWithMarketParams(quantity.toFixed(Math.max(0, m.baseLotsDecimals)), tickParams(m))
  if (lots <= 0n) throw new PhoenixInputError('This position is smaller than the market’s smallest size.')
  return lots
}

/**
 * An isolated market order with a worst price on both sides, filled in full or not at all, funded with
 * `marginUsd` from the Phoenix account. Take-profit and stop-loss are added on the whole position in the same
 * transaction. Phoenix's order API is asked for its liquidation estimate.
 */
export async function buildOpen(a: OpenArgs): Promise<{ transaction: string; liquidationPrice: number | null }> {
  const long = a.side === 'long'
  const lots = lotsFor(a.market, a.quantity)
  const limitTicks = priceUsdToTicksWithMarketParams(
    a.worstPrice.toFixed(8),
    tickParams(a.market),
    long ? 'ceil' : 'floor',
  )
  const flow = await client.ixs.buildPlaceMarketOrderFlow({
    authority: address(a.wallet) as never,
    marginType: MarginType.Isolated,
    minBaseLotsToFill: lots as never,
    numBaseLots: lots as never,
    priceInTicksLimit: limitTicks,
    side: long ? Side.Bid : Side.Ask,
    skipTransferToParent: true,
    symbol: toSymbol(a.market.symbol),
    transferAmount: quoteLotsOf(a.marginUsd),
  })
  const instructions = asInstructions(flow.instructions)
  const closeSide = long ? 'sell' : 'buy'
  const above = long ? a.takeProfit : a.stopLoss
  const below = long ? a.stopLoss : a.takeProfit
  if (above !== null || below !== null) {
    const exits = await client.api.orders().placePositionConditionalOrder({
      authority: a.wallet,
      isIsolated: true,
      sizePercent: 100,
      symbol: a.market.symbol,
      traderPdaIndex: 0,
      traderSubaccountIndex: flow.subaccountIndex,
      ...(above !== null ? { greaterTrigger: { side: closeSide, triggerPrice: above } } : {}),
      ...(below !== null ? { lessTrigger: { side: closeSide, triggerPrice: below } } : {}),
    })
    instructions.push(...asInstructions(exits))
  }
  const estimate = await client.api
    .orders()
    .placeIsolatedMarketOrderEnhanced({
      authority: a.wallet,
      numBaseLots: Number(lots),
      side: long ? 'buy' : 'sell',
      symbol: a.market.symbol,
      transferAmount: Number(quoteLotsOf(a.marginUsd)),
    })
    .catch(() => null)
  const liq = Number(estimate?.estimatedLiquidationPriceUsd)
  return {
    liquidationPrice: Number.isFinite(liq) && liq > 0 ? liq : null,
    transaction: await safeForWallet(a.wallet, await compileForWallet(a.wallet, instructions)),
  }
}

/**
 * A post-only isolated limit order (Smart and Pro "limit" execution): it rests on the book and never takes
 * liquidity, so it either fills as a maker or stays until cancelled. Exits use Phoenix's conditional limit API.
 */
export async function buildLimitOpen(a: OpenArgs & { price: number }): Promise<string> {
  const long = a.side === 'long'
  const lots = lotsFor(a.market, a.quantity)
  const above = long ? a.takeProfit : a.stopLoss
  const below = long ? a.stopLoss : a.takeProfit
  const closeSide = long ? 'sell' : 'buy'
  const base = {
    authority: a.wallet,
    isPostOnly: true,
    numBaseLots: Number(lots),
    priceInTicks: Number(
      priceUsdToTicksWithMarketParams(a.price.toFixed(8), tickParams(a.market), long ? 'floor' : 'ceil'),
    ),
    side: long ? 'buy' : 'sell',
    symbol: a.market.symbol,
    transferAmount: Number(quoteLotsOf(a.marginUsd)),
  }
  const ixs =
    above === null && below === null
      ? await client.api.orders().placeIsolatedLimitOrder(base)
      : await client.api.orders().placeIsolatedLimitOrderWithConditionals({
          ...base,
          ...(above !== null ? { greaterTrigger: { side: closeSide, triggerPrice: above } } : {}),
          ...(below !== null ? { lessTrigger: { side: closeSide, triggerPrice: below } } : {}),
        } as never)
  return safeForWallet(a.wallet, await compileForWallet(a.wallet, asInstructions(ixs)))
}

/** Cancel resting orders in one isolated subaccount and sweep its USDC back to the account. */
export async function buildCancel(wallet: string, market: PerpMarket, subaccountIndex: number): Promise<string> {
  const res = await client.ixs.buildCloseAndSweepIsolatedSubaccount({
    authority: address(wallet) as never,
    cancelAllSymbol: toSymbol(market.symbol),
    subaccountIndex,
  })
  return safeForWallet(wallet, await compileForWallet(wallet, asInstructions(res.instructions)))
}

export class PhoenixInputError extends Error {}

/** Close an isolated position at market (worst price 2% from the mark) and sweep its USDC back to the account. */
export async function buildClose(args: {
  wallet: string
  market: PerpMarket
  subaccountIndex: number
  side: PerpSide
  baseLots: bigint
}): Promise<string> {
  const long = args.side === 'long'
  const limit = args.market.markPrice * (long ? 0.98 : 1.02)
  const res = await client.ixs.buildCloseAndSweepIsolatedSubaccount({
    authority: address(args.wallet) as never,
    cancelAllSymbol: toSymbol(args.market.symbol),
    close: {
      numBaseLots: args.baseLots as never,
      priceInTicksLimit: priceUsdToTicksWithMarketParams(
        limit.toFixed(8),
        tickParams(args.market),
        long ? 'floor' : 'ceil',
      ),
      side: long ? Side.Ask : Side.Bid,
      symbol: toSymbol(args.market.symbol),
    },
    subaccountIndex: args.subaccountIndex,
  })
  return safeForWallet(args.wallet, await compileForWallet(args.wallet, asInstructions(res.instructions)))
}

// ---- Account view ----

export interface AccountPosition {
  symbol: string
  side: PerpSide
  size: number
  baseLots: bigint
  entryPrice: number
  markPrice: number | null
  pnlUsd: number | null
  liquidationPrice: number | null
  takeProfit: number | null
  stopLoss: number | null
  subaccountIndex: number
  /** Collateral in the isolated subaccount (its whole margin), when Phoenix sent margin data. */
  marginUsd: number | null
}

export interface AccountOrder {
  symbol: string
  side: PerpSide
  priceUsd: number
  size: number
  subaccountIndex: number
}

const toNum = (v: string | number | null | undefined) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/** Positions and free USDC from Phoenix's trader-state snapshot, priced at the live marks. */
export function accountView(state: TraderStateSnapshotResponse, markets: PerpMarket[]) {
  const subs = state.snapshot.subaccounts
  const main = subs.find((s) => s.subaccountIndex === 0)
  const freeUsd = main ? toNum(main.margin?.withdrawableQuoteCollateral.ui) : null
  const positions: AccountPosition[] = []
  const orders: AccountOrder[] = []
  for (const sub of subs) {
    for (const group of sub.orders) {
      for (const o of group.orders) {
        if (o.status && o.status !== 'active') continue
        const price = toNum(o.priceUsd)
        const size = toNum(o.sizeRemainingUnits)
        if (price === null || size === null || size <= 0) continue
        orders.push({
          priceUsd: price,
          side: o.side === 'bid' ? 'long' : 'short',
          size,
          subaccountIndex: sub.subaccountIndex,
          symbol: group.symbol,
        })
      }
    }
    for (const p of sub.positions) {
      const lots = BigInt(p.basePositionLots)
      if (lots === 0n) continue
      const m = markets.find((x) => x.symbol.toLowerCase() === p.symbol.toLowerCase()) ?? null
      const abs = lots < 0n ? -lots : lots
      const size =
        toNum(p.basePositionUnits) !== null
          ? Math.abs(toNum(p.basePositionUnits) ?? 0)
          : m
            ? Number(abs) / 10 ** m.baseLotsDecimals
            : 0
      const tickToUsd = (t: string | undefined) =>
        t && m ? ticksToUsdWithMarketParams(t, { baseLotsDecimals: m.baseLotsDecimals, tickSize: m.tickSize }) : null
      const entry = toNum(p.entryPriceUsd) ?? tickToUsd(p.entryPriceTicks) ?? 0
      const side: PerpSide = lots < 0n ? 'short' : 'long'
      const triggers = sub.triggers.find((t) => t.symbol.toLowerCase() === p.symbol.toLowerCase())
      const tp = p.conditionalTakeProfitTriggers[0] ?? triggers?.conditionalTakeProfitTriggers[0]
      const sl = p.conditionalStopLossTriggers[0] ?? triggers?.conditionalStopLossTriggers[0]
      const mark = m?.markPrice ?? null
      positions.push({
        baseLots: abs,
        entryPrice: entry,
        liquidationPrice: toNum(sub.margin?.positions[p.symbol]?.liquidationPrice.ui),
        marginUsd: sub.subaccountIndex > 0 ? toNum(sub.margin?.effectiveCollateral.ui) : null,
        markPrice: mark,
        pnlUsd: mark === null ? null : (side === 'long' ? mark - entry : entry - mark) * size,
        side,
        size,
        stopLoss: tickToUsd(sl?.trigger.triggerPriceTicks),
        subaccountIndex: sub.subaccountIndex,
        symbol: p.symbol,
        takeProfit: tickToUsd(tp?.trigger.triggerPriceTicks),
      })
    }
  }
  return { freeUsd, orders, positions, registered: subs.length > 0 }
}

// ---- Market data for Shadow Trade ----

export interface BookSnapshot {
  at: number
  mid: number
  /** [price USD, size in base units], best first. */
  bids: [number, number][]
  asks: [number, number][]
}

/**
 * The L2 book now. Phoenix sends [price, size] pairs; the price is checked against the live mark (within 2%) so a
 * book in other units is never used.
 */
export async function bookNow(market: PerpMarket): Promise<BookSnapshot | null> {
  const view = await client.api.orderbook().getOrderbook(market.symbol)
  const bids = [...view.bids].sort((x, y) => y[0] - x[0]).slice(0, 40)
  const asks = [...view.asks].sort((x, y) => x[0] - y[0]).slice(0, 40)
  const bestBid = bids[0]?.[0]
  const bestAsk = asks[0]?.[0]
  if (bestBid === undefined || bestAsk === undefined) return null
  const mid = view.mid ?? (bestBid + bestAsk) / 2
  if (!(mid > 0) || Math.abs(mid - market.markPrice) / market.markPrice > 0.02) return null
  return { asks, at: Date.now(), bids, mid }
}

export interface Print {
  at: number
  price: number
  size: number
}

/**
 * Market trade prints between `from` and `to` (ms). A print whose price does not match its own quote/base ratio
 * (within 1%) is dropped as unreadable. `complete` is false when Phoenix had more pages than were read.
 */
export async function printsBetween(symbol: string, from: number, to: number) {
  const res = await client.api.trades().getMarketFills(symbol, { endTime: to, limit: 1000, startTime: from })
  const prints: Print[] = []
  for (const f of res.data) {
    const at = f.timestamp < 1e12 ? f.timestamp * 1000 : f.timestamp
    const price = Number(f.price)
    const size = Math.abs(Number(f.baseQty))
    const quote = Math.abs(Number(f.quoteQty))
    if (!(price > 0) || !(size > 0) || at < from || at > to) continue
    if (quote > 0 && Math.abs(quote / size - price) / price > 0.01) continue
    prints.push({ at, price, size })
  }
  return { complete: !res.hasMore, prints }
}

export async function markNow(symbol: string): Promise<number | null> {
  const s = await client.api.markets().getLatestMarketStats(symbol)
  return s.mark_price > 0 ? s.mark_price : null
}

/**
 * The wallet's own fill for one transaction, from Phoenix's trade history: size and average price come from the
 * lot deltas (base lots and quote lots, both documented units); the fee is kept only when it matches the fee rate.
 */
export async function fillOf(wallet: string, market: PerpMarket, signature: string) {
  const res = await client.api.trades().getTraderTradesHistory(wallet, { limit: 50, marketSymbol: market.symbol })
  const rows = res.data.filter((r) => r.signature === signature)
  if (rows.length === 0) return null
  return fillFromLots(
    rows.map((r) => ({
      baseLotsDelta: r.baseLotsDelta,
      fees: r.fees,
      liquidity: r.liquidity,
      quoteLotsDelta: r.virtualQuoteLotsDelta,
    })),
    { baseLotsDecimals: market.baseLotsDecimals, makerFee: market.makerFee, takerFee: market.takerFee },
  )
}

const CANDLE_SPECS = {
  '1d': { frame: '15m', n: 96, stepMs: 15 * 60_000 },
  '1h': { frame: '1m', n: 60, stepMs: 60_000 },
  '30d': { frame: '1h', n: 720, stepMs: 3_600_000 },
  '4h': { frame: '5m', n: 48, stepMs: 5 * 60_000 },
  '7d': { frame: '1h', n: 168, stepMs: 3_600_000 },
} as const

/** Phoenix returns at most 2,500 candles per call; stay under it. */
const PHOENIX_MINUTE_WINDOW = 2_400

/**
 * 1-minute candles for [fromSec, toSec], oldest first, fetched in windows so a 48 h span (2,880 minutes) fits the
 * per-call cap. Same shape as `perpCandles`: [unixSeconds, open, high, low, close, volume].
 */
export async function perpMinuteCandles(symbol: string, fromSec: number, toSec: number) {
  const byTime = new Map<number, [number, number, number, number, number, number]>()
  for (const [start, end] of minuteWindows(fromSec, toSec, PHOENIX_MINUTE_WINDOW)) {
    const rows = await client.api.candles().getCandles(symbol, {
      endTime: (end + 60) * 1000,
      limit: 2_500,
      startTime: start * 1000,
      timeframe: '1m',
    })
    for (const r of rows) {
      const t = r.time > 1e12 ? Math.floor(r.time / 1000) : r.time
      if ([t, r.open, r.high, r.low, r.close].every((n) => Number.isFinite(n)) && r.close > 0) {
        byTime.set(t, [t, r.open, r.high, r.low, r.close, r.volume ?? 0])
      }
    }
  }
  return [...byTime.values()].sort((a, b) => a[0] - b[0])
}

export const isCandleRange = (r: string): r is keyof typeof CANDLE_SPECS => r in CANDLE_SPECS

/** Phoenix candles for a chart, oldest first: [unixSeconds, open, high, low, close, volume]. */
export async function perpCandles(symbol: string, range: keyof typeof CANDLE_SPECS) {
  const spec = CANDLE_SPECS[range]
  const end = Date.now()
  const rows = await client.api.candles().getCandles(symbol, {
    endTime: end,
    limit: spec.n,
    startTime: end - spec.n * spec.stepMs,
    timeframe: spec.frame,
  })
  const candles: [number, number, number, number, number, number][] = []
  for (const r of rows) {
    const t = r.time > 1e12 ? Math.floor(r.time / 1000) : r.time
    if ([t, r.open, r.high, r.low, r.close].every((n) => Number.isFinite(n)) && r.close > 0) {
      candles.push([t, r.open, r.high, r.low, r.close, r.volume ?? 0])
    }
  }
  return candles.sort((a, b) => a[0] - b[0])
}
