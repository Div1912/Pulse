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

/**
 * Phoenix reports funding as a fraction in some fields and a percentage in others. Read a rate as a fraction only
 * when its size fits the market's own cap given in both forms; otherwise say it is unknown.
 */
export function fundingFraction(rate: number, maxFraction: number, maxPercent: number): number | null {
  if (!Number.isFinite(rate)) return null
  const asFraction = Math.abs(rate) <= maxFraction * 1.0001
  const asPercent = Math.abs(rate) <= maxPercent * 1.0001
  if (asFraction && maxPercent > maxFraction * 50) return rate
  if (!asFraction && asPercent) return rate / 100
  return asFraction ? rate : null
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
