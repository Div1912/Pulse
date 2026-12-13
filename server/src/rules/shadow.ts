/**
 * Shadow Swap: after a real Pulse swap, price the same trade two other ways and compare, all against the CoinGecko
 * price at the moment the person confirmed (the arrival price).
 *
 * - Market: what they actually got.
 * - Limit: a Jupiter limit order 0.3% better than the arrival price, open for 15 minutes. It counts as a possible fill
 *   (never a confirmed one) only if a CoinGecko 1-minute candle traded strictly through the limit price. If it would not have filled, the person
 *   would have bought at market 15 minutes later, so that real quote is its cost.
 * - Split: half now and half 5 minutes later, both priced with real Jupiter quotes taken at those times.
 *
 * Positive cost = paid more than the arrival price was worth. Every alternative is an estimate from quotes and
 * candles, not an execution, and the app labels it so. A step without data is reported as missing, never filled in.
 */

export type Side = 'buy' | 'sell'
export type Leg = { tokens: number; usd: number }
export type Step = Leg | 'missed'
export type LimitStatus = 'filled' | 'not_filled' | 'unknown'
export type Method = 'market' | 'limit' | 'split'
/** [unix seconds, open, high, low, close, volume] as CoinGecko returns it. */
export type Candle = [number, number, number, number, number, number]

export const LIMIT_OFFSET = 0.003
export const LIMIT_WINDOW_MS = 15 * 60_000
export const SPLIT_DELAY_MS = 5 * 60_000
/** Jupiter Limit Order V2 base fee for non-stable pairs (0.1%); the routing fee is taken to match the market swap. */
export const LIMIT_BASE_FEE = 0.001
export const MIN_FOR_ADVICE = 20

export interface ShadowRecord {
  id: string
  wallet: string
  signature: string | null
  at: number
  mint: string
  symbol: string
  side: Side
  usd: number
  tokens: number
  arrivalPrice: number
  pool: string
  inputMint: string
  outputMint: string
  /** Full input amount in raw units (USDC, lamports or the token being sold). */
  amountRaw: string
  decimals: number
  payIn: 'usdc' | 'sol'
  jupFeeBps: number | null
  limitPrice: number
  split1?: Step
  split2?: Step
  fallback?: Step
  limit?: LimitStatus
}

/** Paid above (buy) or received below (sell) what the arrival price says the trade was worth. */
export const costOf = (side: Side, leg: Leg, arrival: number) =>
  side === 'buy' ? leg.usd - leg.tokens * arrival : leg.tokens * arrival - leg.usd

export const limitPriceFor = (side: Side, arrival: number) =>
  side === 'buy' ? arrival * (1 - LIMIT_OFFSET) : arrival * (1 + LIMIT_OFFSET)

/**
 * Would a resting limit order have filled? Only candles that start at or after the trade and before the window
 * ends count, and the price must trade strictly through the limit (a touch is not enough: the order may sit behind
 * others in the queue). If no candle in the data reaches near the window's end, the answer is unknown.
 */
export function limitOutcome(side: Side, limit: number, candles: Candle[], from: number, to: number): LimitStatus {
  const inWindow = candles.filter(([t]) => t * 1000 >= from && t * 1000 < to)
  const through = inWindow.some(([, , high, low]) => (side === 'buy' ? low < limit : high > limit))
  if (through) return 'filled'
  const latest = Math.max(...candles.map(([t]) => t * 1000), Number.NEGATIVE_INFINITY)
  return latest >= to - 2 * 60_000 ? 'not_filled' : 'unknown'
}

export interface ShadowScore {
  done: boolean
  market: number
  limit: { status: LimitStatus | 'pending'; cost: number | null }
  split: { status: 'done' | 'missed' | 'pending'; cost: number | null }
  best: Method | null
  saving: number | null
}

const isLeg = (s: Step | undefined): s is Leg => typeof s === 'object' && s !== null

export function scoreShadow(r: ShadowRecord): ShadowScore {
  const market = costOf(r.side, { tokens: r.tokens, usd: r.usd }, r.arrivalPrice)
  const feeRate = LIMIT_BASE_FEE + (r.jupFeeBps ?? 0) / 10_000

  let limitCost: number | null = null
  if (r.limit === 'filled') {
    limitCost =
      r.side === 'buy'
        ? r.usd * (1 - r.arrivalPrice / r.limitPrice) + r.usd * feeRate
        : r.tokens * r.arrivalPrice - r.tokens * r.limitPrice * (1 - feeRate)
  } else if (r.limit === 'not_filled' && isLeg(r.fallback)) {
    limitCost = costOf(r.side, r.fallback, r.arrivalPrice)
  }
  const limitStatus = r.limit ?? 'pending'

  let splitCost: number | null = null
  let splitStatus: ShadowScore['split']['status'] = 'pending'
  if (isLeg(r.split1) && isLeg(r.split2)) {
    splitCost = costOf(
      r.side,
      { tokens: r.split1.tokens + r.split2.tokens, usd: r.split1.usd + r.split2.usd },
      r.arrivalPrice,
    )
    splitStatus = 'done'
  } else if (r.split1 === 'missed' || r.split2 === 'missed') splitStatus = 'missed'

  const done =
    r.limit !== undefined && (r.limit !== 'not_filled' || r.fallback !== undefined) && splitStatus !== 'pending'
  const options: [Method, number][] = [['market', market]]
  if (limitCost !== null) options.push(['limit', limitCost])
  if (splitCost !== null) options.push(['split', splitCost])
  const [best, bestCost] = options.reduce((a, b) => (b[1] < a[1] ? b : a))

  return {
    best: done ? best : null,
    done,
    limit: { cost: limitCost, status: limitStatus },
    market,
    saving: done ? market - bestCost : null,
    split: { cost: splitCost, status: splitStatus },
  }
}

const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  const hi = s[m] ?? 0
  return s.length % 2 ? hi : ((s[m - 1] ?? hi) + hi) / 2
}

export interface ShadowAdvice {
  scored: number
  needed: number
  /** Null until `needed` trades are scored. */
  method: Method | null
  /** Median saving per trade against market for the advised method, in USD. */
  medianSaving: number | null
  /** Share of limit orders that would have filled, in %. */
  limitFillPct: number | null
}

/** Advice only once there are enough scored trades; otherwise it says how many more are needed. */
export function adviseShadow(scores: ShadowScore[]): ShadowAdvice {
  const done = scores.filter((s) => s.done)
  const decided = done.filter((s) => s.limit.status === 'filled' || s.limit.status === 'not_filled')
  const limitFillPct =
    decided.length > 0 ? (decided.filter((s) => s.limit.status === 'filled').length / decided.length) * 100 : null
  if (done.length < MIN_FOR_ADVICE) {
    return { limitFillPct, medianSaving: null, method: null, needed: MIN_FOR_ADVICE, scored: done.length }
  }
  const savings = (pick: (s: ShadowScore) => number | null) =>
    done.flatMap((s) => {
      const c = pick(s)
      return c === null ? [] : [s.market - c]
    })
  const candidates: [Method, number | null][] = [
    ['limit', median(savings((s) => s.limit.cost))],
    ['split', median(savings((s) => s.split.cost))],
  ]
  const [method, saving] = candidates.reduce<[Method, number]>(
    (a, [m, v]) => (v !== null && v > a[1] ? [m, v] : a),
    ['market', 0],
  )
  return {
    limitFillPct,
    medianSaving: method === 'market' ? 0 : saving,
    method,
    needed: MIN_FOR_ADVICE,
    scored: done.length,
  }
}
