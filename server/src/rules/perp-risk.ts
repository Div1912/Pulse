import type { PerpBookLevel, PerpBookResponse, PerpFundingEstimate, PerpRecentTrade, PerpRiskPlan } from '../api-types'
import {
  liquidationPrice,
  MAX_MARGIN_USD,
  MIN_MARGIN_USD,
  MODES,
  modeCap,
  type PerpMode,
  type PerpSide,
  stopBeforeLiquidation,
} from './perps'

/**
 * Risk-first sizing for perps: the person says how much they are willing to lose at the stop and where the stop and
 * target sit, and Pulse works out the position, margin and leverage. It only produces numbers. The order then goes
 * through the same checks and the same Phoenix build as a margin-first order, so Protect, Smart and Pro rules, fee
 * budgets and collateral checks cannot be skipped by choosing this way in.
 */

export const MIN_PLANNED_LOSS_USD = 0.5
export const MAX_PLANNED_LOSS_USD = 5_000
export const MIN_STOP_PCT = 0.2
export const MAX_STOP_PCT = 50
export const MIN_TARGET_PCT = 0.2
export const MAX_TARGET_PCT = 1_000

export interface RiskRequest {
  plannedLossUsd: number
  /** Distance from the entry to the stop-loss, in percent (2 = 2%). */
  stopPct: number
  /** Distance from the entry to the take-profit, in percent. Null for no take-profit. */
  targetPct: number | null
  /** Most margin to commit. Null means as much of the free collateral as needed. */
  maxMarginUsd: number | null
}

/** Reads a Risk-first request from a JSON body; null when the body is a margin-first order. */
export function parseRiskRequest(body: Record<string, unknown> | null): RiskRequest | 'invalid' | null {
  if (body?.sizing !== 'risk') return null
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.NaN)
  const plannedLossUsd = num(body.plannedLossUsd)
  const stopPct = num(body.stopPct)
  const targetPct = body.targetPct === null || body.targetPct === undefined ? null : num(body.targetPct)
  const maxMarginUsd = body.maxMarginUsd === null || body.maxMarginUsd === undefined ? null : num(body.maxMarginUsd)
  if (Number.isNaN(plannedLossUsd) || Number.isNaN(stopPct)) return 'invalid'
  if (targetPct !== null && Number.isNaN(targetPct)) return 'invalid'
  if (maxMarginUsd !== null && Number.isNaN(maxMarginUsd)) return 'invalid'
  return { maxMarginUsd, plannedLossUsd, stopPct, targetPct }
}

export interface RiskContext {
  mode: PerpMode
  side: PerpSide
  /** Mark price for a market order, the resting price for a limit order. */
  entry: number
  execution: 'market' | 'limit'
  takerFee: number
  makerFee: number
  venueMaxLeverage: number
  maintenancePct: number
  tickSize: number
  baseLotsDecimals: number
  /** Collateral that can be committed now (Phoenix free balance, or practice cash). Null when not known. */
  freeCollateralUsd: number | null
}

export type RiskResult =
  { ok: true; plan: PerpRiskPlan } | { ok: false; code: string; message: string; maxPlannedLossUsd: number | null }

const refuse = (code: string, message: string, maxPlannedLossUsd: number | null = null): RiskResult => ({
  code,
  maxPlannedLossUsd,
  message,
  ok: false,
})

const cents = (n: number) => Math.round(n * 100) / 100
const usd = (n: number) => `$${n.toFixed(2)}`

export function sizeRiskOrder(req: RiskRequest, ctx: RiskContext): RiskResult {
  const { entry, side } = ctx
  if (!(entry > 0)) return refuse('no_price', 'Pulse could not read the market price, so it stopped this order.')
  if (!(req.plannedLossUsd >= MIN_PLANNED_LOSS_USD) || req.plannedLossUsd > MAX_PLANNED_LOSS_USD) {
    return refuse('bad_loss', `Choose a planned loss between $${MIN_PLANNED_LOSS_USD} and $${MAX_PLANNED_LOSS_USD}.`)
  }
  if (!(req.stopPct >= MIN_STOP_PCT) || req.stopPct > MAX_STOP_PCT) {
    return refuse(
      'bad_stop',
      `The stop-loss must be between ${MIN_STOP_PCT}% and ${MAX_STOP_PCT}% away from the price.`,
    )
  }
  const long = side === 'long'
  const maxTarget = long ? MAX_TARGET_PCT : 95
  if (req.targetPct !== null && (!(req.targetPct >= MIN_TARGET_PCT) || req.targetPct > maxTarget)) {
    return refuse(
      'bad_take_profit',
      `The take-profit must be between ${MIN_TARGET_PCT}% and ${maxTarget}% away from the price.`,
    )
  }

  // Round both exits to Phoenix's price step the careful way: the stop away from the entry (so the loss is not
  // understated) and the target toward it (so the gain is not overstated).
  const tick = ctx.tickSize > 0 ? ctx.tickSize : 0
  const toTick = (p: number) => (tick ? (long ? Math.floor(p / tick + 1e-9) : Math.ceil(p / tick - 1e-9)) * tick : p)
  const stopLoss = toTick(entry * (long ? 1 - req.stopPct / 100 : 1 + req.stopPct / 100))
  const takeProfit =
    req.targetPct === null ? null : toTick(entry * (long ? 1 + req.targetPct / 100 : 1 - req.targetPct / 100))
  if (!(long ? stopLoss < entry : stopLoss > entry) || !(stopLoss > 0)) {
    return refuse('bad_stop', 'The stop-loss is too close to the price for this market’s price step.')
  }
  if (takeProfit !== null && (!(long ? takeProfit > entry : takeProfit < entry) || !(takeProfit > 0))) {
    return refuse('bad_take_profit', 'The take-profit is too close to the price for this market’s price step.')
  }

  const openFee = ctx.execution === 'limit' ? ctx.makerFee : ctx.takerFee
  const closeFee = ctx.takerFee // stop and target exits are triggered market orders
  const stopDistance = Math.abs(entry - stopLoss)
  const lossPerUnit = stopDistance + entry * openFee + stopLoss * closeFee

  const step = 10 ** -Math.max(0, ctx.baseLotsDecimals)
  const quantity = Number(
    (Math.floor(req.plannedLossUsd / lossPerUnit / step + 1e-9) * step).toFixed(Math.max(0, ctx.baseLotsDecimals)),
  )
  if (!(quantity > 0)) {
    return refuse('too_small', 'The planned loss is too small for this market’s smallest position size.')
  }
  const notionalUsd = quantity * entry
  const entryFeeUsd = notionalUsd * openFee
  const exitFeeUsd = quantity * stopLoss * closeFee
  const lossAtStopUsd = quantity * lossPerUnit

  let profitAtTargetUsd: number | null = null
  let grossRR: number | null = null
  let netRR: number | null = null
  if (takeProfit !== null) {
    grossRR = Math.abs(takeProfit - entry) / stopDistance
    profitAtTargetUsd = quantity * Math.abs(takeProfit - entry) - entryFeeUsd - quantity * takeProfit * closeFee
    if (!(profitAtTargetUsd > 0)) {
      return refuse('target_too_close', 'Fees would use up the whole gain at this take-profit. Move it further away.')
    }
    netRR = profitAtTargetUsd / lossAtStopUsd
  }

  // Margin and leverage: the lowest leverage that fits the collateral (the most margin, so the farthest liquidation).
  const cap = modeCap(ctx.mode, ctx.venueMaxLeverage)
  const free = ctx.freeCollateralUsd === null ? Number.POSITIVE_INFINITY : ctx.freeCollateralUsd - entryFeeUsd
  const available = Math.min(req.maxMarginUsd ?? Number.POSITIVE_INFINITY, MAX_MARGIN_USD, free)
  if (!(available >= MIN_MARGIN_USD)) {
    return refuse(
      'low_free',
      ctx.freeCollateralUsd !== null && ctx.freeCollateralUsd < MIN_MARGIN_USD + entryFeeUsd
        ? `Add USDC first: ${usd(ctx.freeCollateralUsd)} is free and a position needs at least ${usd(MIN_MARGIN_USD)} of margin plus fees.`
        : `The margin limit must be at least ${usd(MIN_MARGIN_USD)}.`,
    )
  }
  const maxLossFor = (margin: number) => Math.max(0, Math.floor(((cap * margin * lossPerUnit) / entry) * 100) / 100)

  let leverage = Math.max(1, Math.ceil((notionalUsd / available) * 10 - 1e-9) / 10)
  let marginUsd = Math.ceil((notionalUsd / leverage) * 100 - 1e-9) / 100
  while (marginUsd > available + 1e-9 && leverage <= cap) {
    leverage = Math.round((leverage + 0.1) * 10) / 10
    marginUsd = Math.ceil((notionalUsd / leverage) * 100 - 1e-9) / 100
  }
  if (leverage > cap + 1e-9) {
    const fits = maxLossFor(Math.min(available, MAX_MARGIN_USD))
    return refuse(
      'needs_more_collateral',
      `This position needs about ${leverage.toFixed(1)}x leverage with ${usd(Math.min(available, MAX_MARGIN_USD))} of margin, but ${MODES[ctx.mode].label} mode allows ${cap}x on this market. ${
        fits >= MIN_PLANNED_LOSS_USD ? `Plan a loss of ${usd(fits)} or less, ` : 'Widen the stop, '
      }or add USDC.`,
      fits >= MIN_PLANNED_LOSS_USD ? fits : null,
    )
  }
  if (marginUsd < MIN_MARGIN_USD) {
    if (notionalUsd < MIN_MARGIN_USD) {
      return refuse(
        'too_small',
        `This position would be only ${usd(notionalUsd)}; Phoenix needs at least ${usd(MIN_MARGIN_USD)} of margin. Plan a larger loss or use a tighter stop.`,
      )
    }
    marginUsd = MIN_MARGIN_USD
  }
  const effectiveLeverage = notionalUsd / marginUsd

  const liquidation = liquidationPrice(side, entry, effectiveLeverage, ctx.maintenancePct)
  if (!stopBeforeLiquidation(side, stopLoss, liquidation)) {
    return refuse(
      'stop_past_liquidation',
      `At about ${effectiveLeverage.toFixed(1)}x the estimated liquidation price (${liquidation.toFixed(4)}) comes before your stop-loss. Plan a smaller loss or add USDC so less leverage is needed.`,
      maxLossFor(Math.min(available, MAX_MARGIN_USD)) || null,
    )
  }

  return {
    ok: true,
    plan: {
      entryFeeUsd: cents(entryFeeUsd),
      entryPrice: entry,
      execution: ctx.execution,
      exitFeeUsd: cents(exitFeeUsd),
      freeCollateralUsd: ctx.freeCollateralUsd,
      grossRR: grossRR === null ? null : Number(grossRR.toFixed(2)),
      // The nominal leverage Phoenix is given: never below what the margin needs, never above the cap.
      leverage: Math.ceil(effectiveLeverage * 10 - 1e-9) / 10,
      leverageCap: cap,
      liquidationPrice: liquidation,
      lossAtStopUsd: cents(lossAtStopUsd),
      marginUsd,
      mode: ctx.mode,
      netRR: netRR === null ? null : Number(netRR.toFixed(2)),
      notionalUsd: cents(notionalUsd),
      plannedLossUsd: req.plannedLossUsd,
      profitAtTargetUsd: profitAtTargetUsd === null ? null : cents(profitAtTargetUsd),
      quantity,
      side,
      stopLoss,
      stopPct: req.stopPct,
      stopToLiquidationPct: Number(((Math.abs(stopLoss - liquidation) / entry) * 100).toFixed(2)),
      takeProfit,
      targetPct: req.targetPct,
    },
  }
}

/** Share of the stop distance the entry price may move before the sizing is no longer the one the person reviewed. */
export const DRIFT_SHARE_OF_STOP = 0.1

/**
 * Whether the price a Risk-first order was sized from has moved enough that its numbers should be recalculated and
 * shown again before signing. A market order fills near the mark, so it drifts when the mark moves by more than a
 * tenth of the stop distance (that changes the loss at the stop by about a tenth). A resting limit order drifts when
 * the price it would rest at changes.
 */
export function entryDrifted(
  execution: 'market' | 'limit',
  reviewedEntry: number,
  currentEntry: number,
  stopPct: number,
): boolean {
  if (!(reviewedEntry > 0) || !(currentEntry > 0)) return true
  if (execution === 'limit') return reviewedEntry !== currentEntry
  const stopDistance = (reviewedEntry * stopPct) / 100
  return Math.abs(currentEntry - reviewedEntry) > stopDistance * DRIFT_SHARE_OF_STOP
}

/**
 * Pure T7 rule: estimates the 8h and 24h funding cost (or credit) for holding a perp position.
 * Positive `fundingPerInterval` means longs pay shorts; negative means shorts pay longs.
 */
export function estimateFundingHoldCost(input: {
  side: PerpSide
  notionalUsd: number
  fundingPerInterval: number | null
  fundingIntervalHours: number
}): PerpFundingEstimate | null {
  const { fundingIntervalHours, fundingPerInterval, notionalUsd, side } = input
  if (
    fundingPerInterval === null ||
    !Number.isFinite(fundingPerInterval) ||
    !(fundingIntervalHours > 0) ||
    !Number.isFinite(notionalUsd) ||
    !(notionalUsd > 0)
  ) {
    return null
  }
  const intervals8h = 8 / fundingIntervalHours
  const intervals24h = 24 / fundingIntervalHours
  // Positive rate => longs pay (+), shorts receive (-).
  const signedRate = side === 'long' ? fundingPerInterval : -fundingPerInterval
  const cost8hUsd = Math.round(notionalUsd * signedRate * intervals8h * 10_000) / 10_000
  const cost24hUsd = Math.round(notionalUsd * signedRate * intervals24h * 10_000) / 10_000
  const direction: PerpFundingEstimate['direction'] =
    Math.abs(cost8hUsd) < 1e-6 ? 'flat' : cost8hUsd > 0 ? 'pay' : 'receive'
  return {
    cost24hUsd,
    cost8hUsd,
    direction,
    rate24hPct: Math.round(fundingPerInterval * intervals24h * 100 * 10_000) / 10_000,
  }
}

const BOOK_STALE_MS = 60_000

/** Pure T6 formatter: builds cumulative bid/ask levels, spread %, and stale marker from a book snapshot + prints. */
export function formatPerpBook(
  symbol: string,
  book: { asks: [number, number][]; at: number; bids: [number, number][]; mid: number } | null,
  trades: readonly PerpRecentTrade[],
  now = Date.now(),
  depth = 8,
): PerpBookResponse {
  if (!book || now - book.at > BOOK_STALE_MS || book.bids.length === 0 || book.asks.length === 0) {
    return {
      asks: [],
      bids: [],
      mid: null,
      spreadPct: null,
      stale: true,
      symbol,
      trades: [...trades].sort((a, b) => b.at - a.at).slice(0, 15),
      updatedAt: new Date(book?.at ?? now).toISOString(),
    }
  }
  const accumulate = (rows: [number, number][]): PerpBookLevel[] => {
    let cum = 0
    return rows.slice(0, depth).map(([price, size]) => {
      cum += size
      return { cumSize: Number(cum.toFixed(4)), price, size }
    })
  }
  const bids = accumulate(book.bids)
  const asks = accumulate(book.asks)
  const bestBid = bids[0]!.price
  const bestAsk = asks[0]!.price
  const mid = book.mid > 0 ? book.mid : (bestBid + bestAsk) / 2
  const spreadPct = mid > 0 && bestAsk >= bestBid ? Number((((bestAsk - bestBid) / mid) * 100).toFixed(4)) : null
  return {
    asks,
    bids,
    mid,
    spreadPct,
    stale: false,
    symbol,
    trades: [...trades].sort((a, b) => b.at - a.at).slice(0, 15),
    updatedAt: new Date(book.at).toISOString(),
  }
}
