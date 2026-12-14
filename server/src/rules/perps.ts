/**
 * Perps on Phoenix: the checks Pulse runs before it asks a wallet to sign, and Practice perps (paper positions at
 * Phoenix's live mark price). Venue numbers (fees, leverage tiers, maintenance factor) always come from Phoenix's
 * market config; only the mode caps below are Pulse's own choice.
 */

export type PerpMode = 'protect' | 'smart' | 'pro'
export type PerpSide = 'long' | 'short'

/** Pulse's own caps per mode. Protect is the default for everyone. */
export const MODES: Record<PerpMode, { maxLeverage: number | null; stopRequired: boolean; label: string }> = {
  pro: { label: 'Pro', maxLeverage: null, stopRequired: false },
  protect: { label: 'Protect', maxLeverage: 3, stopRequired: true },
  smart: { label: 'Smart', maxLeverage: 10, stopRequired: false },
}

export const MIN_MARGIN_USD = 5
export const MAX_MARGIN_USD = 5000
/** Leverage above this needs a second confirm in the app, in every mode. */
export const CONFIRM_LEVERAGE = 5
/** Worst price a market open accepts, as a share away from the mark. */
export const OPEN_SLIPPAGE = 0.01
export const CLOSE_SLIPPAGE = 0.02

export interface OrderInput {
  mode: PerpMode
  side: PerpSide
  marginUsd: number
  leverage: number
  mark: number
  venueMaxLeverage: number
  takerFee: number
  takeProfit: number | null
  stopLoss: number | null
  /** Risk-first orders size the position themselves; it may not exceed what margin × leverage allows. */
  quantity?: number
}

export type OrderPlan =
  | { ok: true; notionalUsd: number; quantity: number; feeUsd: number; worstPrice: number }
  | { ok: false; code: string; message: string }

const bad = (code: string, message: string): OrderPlan => ({ code, message, ok: false })

export const modeCap = (mode: PerpMode, venueMax: number) => Math.min(MODES[mode].maxLeverage ?? venueMax, venueMax)

/** Every check that can run before Phoenix builds the order. Prices in USD; fee as a fraction (0.0005 = 0.05%). */
export function planOrder(o: OrderInput): OrderPlan {
  if (!(o.mark > 0)) return bad('no_price', 'Pulse could not read the market price, so it stopped this order.')
  if (!(o.marginUsd >= MIN_MARGIN_USD) || o.marginUsd > MAX_MARGIN_USD) {
    return bad('bad_amount', `Choose a margin between $${MIN_MARGIN_USD} and $${MAX_MARGIN_USD}.`)
  }
  const cap = modeCap(o.mode, o.venueMaxLeverage)
  if (!(o.leverage >= 1) || o.leverage > cap) {
    return bad('bad_leverage', `${MODES[o.mode].label} mode allows 1x to ${cap}x on this market.`)
  }
  if (MODES[o.mode].stopRequired && o.stopLoss === null) {
    return bad('stop_required', 'Protect mode needs a stop-loss on every position.')
  }
  const long = o.side === 'long'
  if (o.stopLoss !== null && (long ? o.stopLoss >= o.mark : o.stopLoss <= o.mark)) {
    return bad('bad_stop', `The stop-loss must be ${long ? 'below' : 'above'} the current price.`)
  }
  if (o.takeProfit !== null && (long ? o.takeProfit <= o.mark : o.takeProfit >= o.mark)) {
    return bad('bad_take_profit', `The take-profit must be ${long ? 'above' : 'below'} the current price.`)
  }
  if (o.quantity !== undefined) {
    const notional = o.quantity * o.mark
    if (!(o.quantity > 0) || notional > o.marginUsd * o.leverage * 1.0001) {
      return bad('bad_size', 'The position is larger than this margin and leverage allow.')
    }
    return {
      feeUsd: notional * o.takerFee,
      notionalUsd: notional,
      ok: true,
      quantity: o.quantity,
      worstPrice: long ? o.mark * (1 + OPEN_SLIPPAGE) : o.mark * (1 - OPEN_SLIPPAGE),
    }
  }
  const notionalUsd = o.marginUsd * o.leverage
  return {
    feeUsd: notionalUsd * o.takerFee,
    notionalUsd,
    ok: true,
    quantity: notionalUsd / o.mark,
    worstPrice: long ? o.mark * (1 + OPEN_SLIPPAGE) : o.mark * (1 - OPEN_SLIPPAGE),
  }
}

/** A stop-loss beyond the liquidation price never gets the chance to fire. */
export const stopBeforeLiquidation = (side: PerpSide, stop: number, liquidation: number) =>
  side === 'long' ? stop > liquidation : stop < liquidation

/** Phoenix quote lots per dollar (the SDK's QUOTE_LOTS_PER_USD). */
const QUOTE_LOTS = 1_000_000

/**
 * One fill from the wallet's trade-history rows for a transaction. Size and average price come from the lot deltas
 * (base lots and quote lots are documented units). Phoenix's `fees` field is not labelled, so it is read as USD or
 * as quote lots only when one of those lands within 5x of size × the market's fee rate; otherwise the fee is null.
 */
export function fillFromLots(
  rows: { baseLotsDelta: string; quoteLotsDelta: string; fees: string; liquidity: 'maker' | 'taker' }[],
  m: { baseLotsDecimals: number; takerFee: number; makerFee: number },
): { side: 'buy' | 'sell'; size: number; avgPrice: number; feeUsd: number | null; taker: boolean } | null {
  let base = 0
  let quote = 0
  let fees = 0
  let taker = false
  for (const r of rows) {
    base += Number(r.baseLotsDelta)
    quote += Math.abs(Number(r.quoteLotsDelta))
    fees += Math.abs(Number(r.fees))
    if (r.liquidity === 'taker') taker = true
  }
  const size = Math.abs(base) / 10 ** m.baseLotsDecimals
  const notional = quote / QUOTE_LOTS
  if (!(size > 0) || !(notional > 0) || !Number.isFinite(fees)) return null
  const expected = notional * (taker ? m.takerFee : m.makerFee)
  let feeUsd: number | null = null
  if (expected === 0) feeUsd = fees === 0 ? 0 : null
  else {
    for (const scale of [1, QUOTE_LOTS]) {
      const usd = fees / scale
      if (usd >= expected / 5 && usd <= expected * 5) {
        feeUsd = usd
        break
      }
    }
  }
  return { avgPrice: notional / size, feeUsd, side: base > 0 ? 'buy' : 'sell', size, taker }
}

// ---- Practice perps ----

export interface PracticePerp {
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
  /** Funding settled up to here (ms). Positions opened before funding existed start at their open time. */
  fundedTo?: number
  /** Funding paid (positive) or received (negative) so far, in USD; taken from the position's margin. */
  fundingUsd?: number
  /** True when a funding interval passed without a known Phoenix rate, so funding is incomplete. */
  fundingGap?: boolean
}

export interface PracticePerpClose {
  id: string
  symbol: string
  side: PerpSide
  at: number
  pnlUsd: number
  reason: 'closed' | 'take_profit' | 'stop_loss' | 'liquidated'
}

/**
 * Isolated liquidation price: the position is closed when its loss leaves less than the maintenance share of the
 * margin. `maintenancePct` is Phoenix's maintenance risk factor (50 = maintenance margin is 50% of initial margin).
 */
export function liquidationPrice(side: PerpSide, entry: number, leverage: number, maintenancePct: number) {
  const room = (1 - maintenancePct / 100) / leverage
  return side === 'long' ? entry * (1 - room) : entry * (1 + room)
}

/** Same rule from the margin that is left (after funding), for a position of `size` units. */
export function liquidationFromMargin(
  p: Pick<PracticePerp, 'side' | 'entry' | 'size'>,
  marginUsd: number,
  maintenancePct: number,
) {
  const room = (Math.max(0, marginUsd) * (1 - maintenancePct / 100)) / p.size
  return p.side === 'long' ? p.entry - room : p.entry + room
}

/**
 * Funding for whole intervals since `fundedTo`. Positive `rate` (a fraction of price per interval) means longs pay
 * shorts. Each interval is charged on the notional at `mark`. Returns the payment (positive = paid) and the new
 * settled-to time; with an unknown rate the time still moves on and `gap` is set, so nothing is guessed.
 */
export function fundingDue(
  p: Pick<PracticePerp, 'side' | 'size' | 'openedAt' | 'fundedTo'>,
  rate: number | null,
  mark: number,
  intervalMs: number,
  now: number,
) {
  const from = p.fundedTo ?? p.openedAt
  const intervals = Math.floor((now - from) / intervalMs)
  if (intervals <= 0) return { fundedTo: from, gap: false, paid: 0 }
  const fundedTo = from + intervals * intervalMs
  if (rate === null) return { fundedTo, gap: true, paid: 0 }
  const perInterval = rate * mark * p.size * (p.side === 'long' ? 1 : -1)
  return { fundedTo, gap: false, paid: perInterval * intervals }
}

export const perpPnl = (p: Pick<PracticePerp, 'side' | 'size' | 'entry'>, price: number) =>
  (p.side === 'long' ? price - p.entry : p.entry - price) * p.size

/** Which exit, if any, the mark has reached. Liquidation is checked first: it wins over a stop past it. */
export function exitReached(p: PracticePerp, mark: number): PracticePerpClose['reason'] | null {
  const long = p.side === 'long'
  if (long ? mark <= p.liquidation : mark >= p.liquidation) return 'liquidated'
  if (p.stopLoss !== null && (long ? mark <= p.stopLoss : mark >= p.stopLoss)) return 'stop_loss'
  if (p.takeProfit !== null && (long ? mark >= p.takeProfit : mark <= p.takeProfit)) return 'take_profit'
  return null
}

/**
 * Money back from closing at `price`: margin plus profit, less the taker fee on the closing notional. A liquidation
 * returns nothing.
 */
export function closeReturn(p: PracticePerp, price: number, takerFee: number, reason: PracticePerpClose['reason']) {
  if (reason === 'liquidated') return { back: 0, pnl: -p.marginUsd }
  const pnl = perpPnl(p, price) - p.size * price * takerFee
  return { back: Math.max(0, p.marginUsd + pnl), pnl: Math.max(-p.marginUsd, pnl) }
}

// ---- Mode rules: fee budget and funding alerts ----

/** Pulse's own thresholds per mode (they are choices, not venue numbers). */
export const MODE_RULES: Record<
  PerpMode,
  { feeBudget: 'block' | 'warn' | 'show'; fundingAlertPctPerDay: number; limitOrders: boolean }
> = {
  pro: { feeBudget: 'show', fundingAlertPctPerDay: 2, limitOrders: true },
  protect: { feeBudget: 'block', fundingAlertPctPerDay: 0.5, limitOrders: false },
  smart: { feeBudget: 'warn', fundingAlertPctPerDay: 1, limitOrders: true },
}

export const FEE_BUDGETS = [5, 10, 25, 50] as const

/** Start of the current calendar month in India time (IST, UTC+5:30), as ms. */
export function istMonthStart(now: number): number {
  const ist = new Date(now + 5.5 * 3_600_000)
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), 1) - 5.5 * 3_600_000
}

export type FeeCheck = { status: 'ok' } | { status: 'warn' | 'block'; message: string }

/** Protect stops a new position that would take this month's Phoenix fees over budget; Smart warns; Pro only shows. */
export function feeBudgetCheck(
  mode: PerpMode,
  budgetUsd: number | null,
  spentUsd: number,
  nextFeeUsd: number,
): FeeCheck {
  if (budgetUsd === null || spentUsd + nextFeeUsd <= budgetUsd) return { status: 'ok' }
  const message = `This month's Phoenix fees would reach $${(spentUsd + nextFeeUsd).toFixed(2)}, over your $${budgetUsd.toFixed(0)} budget.`
  const rule = MODE_RULES[mode].feeBudget
  return rule === 'block'
    ? { message, status: 'block' }
    : rule === 'warn'
      ? { message, status: 'warn' }
      : { status: 'ok' }
}

/**
 * What funding costs a position per day at the last settled rate, and whether that crosses the mode's alert line
 * (a share of the position's margin per day). Funding in your favour never alerts.
 */
export function fundingAlert(
  mode: PerpMode,
  p: { side: PerpSide; size: number; marginUsd: number | null },
  rate: number | null,
  intervalHours: number,
  mark: number,
) {
  if (rate === null || !(intervalHours > 0)) return null
  const perInterval = rate * mark * p.size * (p.side === 'long' ? 1 : -1)
  const dailyUsd = perInterval * (24 / intervalHours)
  const against = dailyUsd > 0
  const pctOfMargin = p.marginUsd && p.marginUsd > 0 ? (dailyUsd / p.marginUsd) * 100 : null
  return {
    against,
    alert: against && pctOfMargin !== null && pctOfMargin >= MODE_RULES[mode].fundingAlertPctPerDay,
    dailyUsd,
    pctOfMarginPerDay: pctOfMargin,
  }
}
