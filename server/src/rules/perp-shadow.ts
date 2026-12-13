/**
 * Perps Shadow Trade: every real perp market order sent through Pulse is priced three other ways, all against the
 * mid price of the recorded Phoenix L2 book at the moment the order was built (the arrival mid).
 *
 * - Immediate: walk the recorded arrival book for the full size, taker fee.
 * - Maker-first: a post-only order at the best bid (buy) or best ask (sell) for 30 s. It is filled only by trade
 *   prints that went strictly through its price (a print at the price may have filled orders queued ahead), up to
 *   the volume of those prints, so it can fill in part. What is left at 30 s crosses the spread on the book recorded
 *   then, at the taker fee.
 * - Split: half on the arrival book, half on the 30-second book, taker fee on both.
 *
 * Each method also gets markouts: how the mark moved 1 and 5 minutes later against its average price. The
 * comparison uses cost minus the 5-minute markout, so a cheap fill that was followed by an adverse move is not
 * favoured. A step without data is reported as missing; nothing is filled in.
 */

export type Side = 'buy' | 'sell'
export type Level = [number, number]
export type Method = 'immediate' | 'maker_first' | 'split'

export const MAKER_WINDOW_MS = 30_000
export const MIN_VERIFIED = 20

export interface Book {
  at: number
  mid: number
  bids: Level[]
  asks: Level[]
}

export interface Fill {
  size: number
  avgPrice: number
  feeUsd: number
}

/** Walk one side of the book for `size` units. Null when the recorded depth is not enough. */
export function walk(book: Book, side: Side, size: number, feeRate: number): Fill | null {
  const levels = side === 'buy' ? book.asks : book.bids
  let left = size
  let cost = 0
  for (const [price, qty] of levels) {
    if (left <= 1e-12) break
    const take = Math.min(left, qty)
    cost += take * price
    left -= take
  }
  if (left > size * 1e-9) return null
  return { avgPrice: cost / size, feeUsd: cost * feeRate, size }
}

/** Cost against the arrival mid in USD: price paid above (buy) or below (sell) the mid, plus fees. */
export const costOf = (side: Side, f: Fill, mid: number) =>
  (side === 'buy' ? (f.avgPrice - mid) * f.size : (mid - f.avgPrice) * f.size) + f.feeUsd

export interface MakerResult {
  status: 'full' | 'partial' | 'none'
  makerSize: number
  fill: Fill | null
}

/**
 * Maker-first: rests at `price`; only prints strictly through it, inside the window, fill it, up to their size. The
 * rest takes the later book. Null `later` with something left over means the outcome is unknown.
 */
export function makerFirst(
  side: Side,
  size: number,
  price: number,
  prints: { at: number; price: number; size: number }[],
  window: { from: number; to: number },
  later: Book | null,
  fees: { maker: number; taker: number },
): MakerResult | null {
  const through = prints.filter(
    (p) => p.at > window.from && p.at <= window.to && (side === 'buy' ? p.price < price : p.price > price),
  )
  const makerSize = Math.min(
    size,
    through.reduce((s, p) => s + p.size, 0),
  )
  const left = size - makerSize
  const makerPart: Fill = { avgPrice: price, feeUsd: makerSize * price * fees.maker, size: makerSize }
  if (left <= size * 1e-9) return { fill: makerPart, makerSize, status: 'full' }
  if (!later) return null
  const rest = walk(later, side, left, fees.taker)
  if (!rest) return null
  const fill = merge(makerSize > 0 ? [makerPart, rest] : [rest])
  return { fill, makerSize, status: makerSize > 0 ? 'partial' : 'none' }
}

export function merge(fills: Fill[]): Fill {
  const size = fills.reduce((s, f) => s + f.size, 0)
  return {
    avgPrice: fills.reduce((s, f) => s + f.avgPrice * f.size, 0) / size,
    feeUsd: fills.reduce((s, f) => s + f.feeUsd, 0),
    size,
  }
}

/** Favourable move after the fill in USD (positive = price moved your way). */
export const markout = (side: Side, f: Fill, mark: number) =>
  side === 'buy' ? (mark - f.avgPrice) * f.size : (f.avgPrice - mark) * f.size

export interface PerpShadowRecord {
  id: string
  wallet: string
  symbol: string
  kind: 'open' | 'close'
  side: Side
  size: number
  fees: { maker: number; taker: number }
  arrival: Book
  signature: string
  /** The wallet's own fill, reconciled from Phoenix's trade history; 'missing' when it never showed up. */
  actual?: (Fill & { verified: true }) | 'missing'
  later?: Book | 'missing'
  prints?: { complete: boolean; list: { at: number; price: number; size: number }[] } | 'missing'
  mark1m?: number | 'missing'
  mark5m?: number | 'missing'
}

export type StepState<T> = { status: 'ok'; value: T } | { status: 'missing' } | { status: 'pending' }

export interface MethodScore {
  costUsd: number | null
  markout1mUsd: number | null
  markout5mUsd: number | null
  /** Cost minus the 5-minute markout: the number methods are compared on. */
  adjustedUsd: number | null
  note: string | null
}

export interface PerpShadowScore {
  done: boolean
  verified: boolean
  actual: MethodScore
  immediate: MethodScore
  makerFirst: MethodScore & { status: MakerResult['status'] | null }
  split: MethodScore
}

const none = (note: string): MethodScore => ({
  adjustedUsd: null,
  costUsd: null,
  markout1mUsd: null,
  markout5mUsd: null,
  note,
})

const num = (v: number | 'missing' | undefined) => (typeof v === 'number' ? v : null)

function scoreFill(r: PerpShadowRecord, f: Fill | null, note: string): MethodScore {
  if (!f) return none(note)
  const m1 = num(r.mark1m)
  const m5 = num(r.mark5m)
  const cost = costOf(r.side, f, r.arrival.mid)
  const mk1 = m1 === null ? null : markout(r.side, f, m1)
  const mk5 = m5 === null ? null : markout(r.side, f, m5)
  return {
    adjustedUsd: mk5 === null ? null : cost - mk5,
    costUsd: cost,
    markout1mUsd: mk1,
    markout5mUsd: mk5,
    note: null,
  }
}

/** Everything the record allows; steps still running leave `done` false. */
export function scorePerpShadow(r: PerpShadowRecord): PerpShadowScore {
  const actualFill = typeof r.actual === 'object' ? r.actual : null
  const later = typeof r.later === 'object' ? r.later : null
  const prints = typeof r.prints === 'object' ? r.prints : null

  const immediate = walk(r.arrival, r.side, r.size, r.fees.taker)
  const bestBid = r.arrival.bids[0]?.[0]
  const bestAsk = r.arrival.asks[0]?.[0]
  const restPrice = r.side === 'buy' ? bestBid : bestAsk
  const maker =
    prints && restPrice !== undefined
      ? makerFirst(
          r.side,
          r.size,
          restPrice,
          prints.list,
          { from: r.arrival.at, to: r.arrival.at + MAKER_WINDOW_MS },
          later,
          r.fees,
        )
      : null
  const halfA = walk(r.arrival, r.side, r.size / 2, r.fees.taker)
  const halfB = later ? walk(later, r.side, r.size / 2, r.fees.taker) : null

  const done =
    r.actual !== undefined &&
    r.later !== undefined &&
    r.prints !== undefined &&
    r.mark1m !== undefined &&
    r.mark5m !== undefined

  return {
    actual: scoreFill(
      r,
      actualFill,
      r.actual === 'missing' ? 'Your fill was not found in Phoenix’s history' : 'Waiting for your fill',
    ),
    done,
    immediate: scoreFill(r, immediate, 'The recorded book was not deep enough'),
    makerFirst: {
      ...scoreFill(
        r,
        maker?.fill ?? null,
        r.prints === 'missing' || r.later === 'missing'
          ? 'Trade prints or the 30-second book are missing'
          : 'Waiting for 30 seconds of trades',
      ),
      note:
        maker && prints && !prints.complete
          ? 'Phoenix returned only part of the trades, so this may undercount fills'
          : maker
            ? null
            : r.prints === 'missing' || r.later === 'missing'
              ? 'Trade prints or the 30-second book are missing'
              : 'Waiting for 30 seconds of trades',
      status: maker?.status ?? null,
    },
    split: scoreFill(
      r,
      halfA && halfB ? merge([halfA, halfB]) : null,
      r.later === 'missing' ? 'The 30-second book is missing' : 'Waiting for the 30-second book',
    ),
    verified: actualFill !== null,
  }
}

/** Small seeded generator so the uncertainty range is the same on every request. */
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  const hi = s[m] ?? 0
  return s.length % 2 ? hi : ((s[m - 1] ?? hi) + hi) / 2
}

/** Median and a 90% bootstrap range for the median (1,000 resamples, fixed seed). */
export function medianWithRange(xs: number[], seed = 7) {
  const rand = rng(seed)
  const meds: number[] = []
  for (let i = 0; i < 1000; i++) {
    const sample = Array.from({ length: xs.length }, () => xs[Math.floor(rand() * xs.length)] ?? 0)
    meds.push(median(sample))
  }
  meds.sort((a, b) => a - b)
  return { high: meds[949] ?? 0, low: meds[50] ?? 0, median: median(xs) }
}

export interface PerpAdvice {
  verified: number
  needed: number
  method: Method | null
  /** Saving per trade against what you did, after markouts, in USD. */
  medianSavingUsd: number | null
  rangeUsd: [number, number] | null
  /** Share of maker-first orders that would have filled in full from prints alone, in %. */
  makerFullPct: number | null
  /** Why no method is advised, when none is. */
  reason: string | null
}

/**
 * Advice only from verified trades (your own fill found) where both your result and the method have a 5-minute
 * markout. A method is advised only when the whole 90% range of its median saving is above zero.
 */
export function advisePerps(scores: PerpShadowScore[]): PerpAdvice {
  const ok = scores.filter((s) => s.done && s.verified && s.actual.adjustedUsd !== null)
  const decided = ok.filter((s) => s.makerFirst.status !== null)
  const makerFullPct = decided.length
    ? (decided.filter((s) => s.makerFirst.status === 'full').length / decided.length) * 100
    : null
  const base = { makerFullPct, needed: MIN_VERIFIED, verified: ok.length }
  if (ok.length < MIN_VERIFIED) {
    return {
      ...base,
      medianSavingUsd: null,
      method: null,
      rangeUsd: null,
      reason: `${MIN_VERIFIED - ok.length} more verified trades needed`,
    }
  }
  let best: PerpAdvice | null = null
  const options: [Method, (s: PerpShadowScore) => number | null][] = [
    ['immediate', (s) => s.immediate.adjustedUsd],
    ['maker_first', (s) => s.makerFirst.adjustedUsd],
    ['split', (s) => s.split.adjustedUsd],
  ]
  for (const [method, pick] of options) {
    const savings = ok.flatMap((s) => {
      const v = pick(s)
      return v === null || s.actual.adjustedUsd === null ? [] : [s.actual.adjustedUsd - v]
    })
    if (savings.length < MIN_VERIFIED) continue
    const r = medianWithRange(savings)
    if (r.low > 0 && (!best || r.median > (best.medianSavingUsd ?? 0))) {
      best = { ...base, medianSavingUsd: r.median, method, rangeUsd: [r.low, r.high], reason: null }
    }
  }
  return (
    best ?? {
      ...base,
      medianSavingUsd: null,
      method: null,
      rangeUsd: null,
      reason: 'No method beat your own fills with confidence',
    }
  )
}
