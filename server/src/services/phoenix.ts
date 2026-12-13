import {
  baseUnitsToBaseLotsWithMarketParams,
  ticksToUsdWithMarketParams,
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
import { fundingFraction, type PerpSide } from '../rules/perps'
import { compileForWallet } from './transfer-build'

/**
 * Phoenix perps through Ellipsis Labs' Rise SDK. Pulse only reads public data and builds unsigned transactions for
 * the person's own wallet; Phoenix's API co-signs a first-time registration as onboarder. Pulse holds no key.
 */
const client = createPhoenixClient({ apiUrl: 'https://perp-api.phoenix.trade', rpcUrl: env.solanaRpc, ws: false })

/** USDC amounts on Phoenix are in quote lots: 1,000,000 per dollar. */
export const QUOTE_LOTS_PER_USD = 1_000_000

export interface PerpMarket {
  symbol: string
  name: string
  status: string
  markPrice: number
  change24hPct: number | null
  volume24hUsd: number
  openInterestUsd: number
  /** Funding per interval as a fraction (0.0001 = 0.01%), or null when Phoenix's units could not be confirmed. */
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

function toMarket(c: ExchangeMarketConfig, s: LatestMarketStatsResponse | undefined): PerpMarket {
  const mark = s?.mark_price ?? 0
  const prev = s?.prev_day_mark_price ?? 0
  return {
    baseLotsDecimals: c.baseLotsDecimals,
    change24hPct: prev > 0 && mark > 0 ? ((mark - prev) / prev) * 100 : null,
    fundingIntervalHours: c.fundingIntervalSeconds / 3600,
    fundingPerInterval: s
      ? fundingFraction(s.current_funding_rate, c.maxFundingRatePerInterval, c.maxFundingRatePerIntervalPercentage)
      : null,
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
  const [configs, stats] = await Promise.all([
    client.api.exchange().getMarkets(),
    client.api.markets().getLatestMarketsStats(),
  ])
  const bySymbol = new Map(stats.markets.map((m) => [m.symbol.toLowerCase(), m]))
  const value = configs
    .map((c) => toMarket(c, bySymbol.get(c.symbol.toLowerCase())))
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
  return compileForWallet(wallet, instructions)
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
  const amount = BigInt(Math.round(usd * QUOTE_LOTS_PER_USD))
  const res = await client.ixs.buildDepositIxs({ amount, authority: address(wallet) as never })
  return compileForWallet(wallet, asInstructions(res.instructions))
}

export async function buildWithdraw(wallet: string, usd: number): Promise<string> {
  const amount = BigInt(Math.round(usd * QUOTE_LOTS_PER_USD))
  const res = await client.ixs.buildWithdrawIxs({ amount, authority: address(wallet) as never })
  return compileForWallet(wallet, asInstructions(res.instructions))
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

const params = (m: PerpMarket) => ({ baseLotsDecimals: m.baseLotsDecimals, tickSize: m.tickSize })

/**
 * An isolated market order funded with `marginUsd` from the Phoenix account, with take-profit and stop-loss on the
 * whole position. Phoenix builds the instructions and estimates the liquidation price.
 */
export async function buildOpen(a: OpenArgs): Promise<{ transaction: string; liquidationPrice: number | null }> {
  const long = a.side === 'long'
  const closeSide = long ? 'sell' : 'buy'
  const above = long ? a.takeProfit : a.stopLoss
  const below = long ? a.stopLoss : a.takeProfit
  const lots = baseUnitsToBaseLotsWithMarketParams(a.quantity.toFixed(a.market.baseLotsDecimals), params(a.market))
  if (lots <= 0n) throw new PhoenixInputError('This position is smaller than the market’s smallest size.')
  const res = await client.api.orders().placeIsolatedMarketOrderEnhanced({
    authority: a.wallet,
    numBaseLots: Number(lots),
    side: long ? 'buy' : 'sell',
    symbol: a.market.symbol,
    transferAmount: Math.round(a.marginUsd * QUOTE_LOTS_PER_USD),
    ...(long
      ? {
          maxPriceInTicks: Number(priceUsdToTicksWithMarketParams(a.worstPrice.toFixed(8), params(a.market), 'ceil')),
        }
      : {}),
    ...(above !== null || below !== null
      ? {
          sizePercent: 100 as const,
          ...(above !== null ? { greaterTrigger: { side: closeSide, triggerPrice: above } } : {}),
          ...(below !== null ? { lessTrigger: { side: closeSide, triggerPrice: below } } : {}),
        }
      : {}),
  })
  const liq = Number(res.estimatedLiquidationPriceUsd)
  return {
    liquidationPrice: Number.isFinite(liq) && liq > 0 ? liq : null,
    transaction: await compileForWallet(a.wallet, asInstructions(res.instructions)),
  }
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
        params(args.market),
        long ? 'floor' : 'ceil',
      ),
      side: long ? Side.Ask : Side.Bid,
      symbol: toSymbol(args.market.symbol),
    },
    subaccountIndex: args.subaccountIndex,
  })
  return compileForWallet(args.wallet, asInstructions(res.instructions))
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
  for (const sub of subs) {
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
  return { freeUsd, positions, registered: subs.length > 0 }
}
