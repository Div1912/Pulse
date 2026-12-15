/** OHLCV tuple returned by `/tokens/:mint/ohlcv`: `[unixSec, open, high, low, close, volume]`. */
export type OhlcvCandle = [number, number, number, number, number, number]

/** Simple moving average; returns null for indices before `period - 1`. */
export function computeSMA(values: readonly number[], period: number): (number | null)[] {
  if (period < 1) return values.map(() => null)
  const out: (number | null)[] = new Array(values.length).fill(null)
  let sum = 0
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!
    if (i >= period) sum -= values[i - period]!
    if (i >= period - 1) out[i] = sum / period
  }
  return out
}

/** Exponential moving average seeded with the initial SMA over `period`. */
export function computeEMA(values: readonly number[], period: number): (number | null)[] {
  if (period < 1 || values.length < period) return values.map(() => null)
  const out: (number | null)[] = new Array(values.length).fill(null)
  const k = 2 / (period + 1)
  let sum = 0
  for (let i = 0; i < period; i++) sum += values[i]!
  let prev = sum / period
  out[period - 1] = prev
  for (let i = period; i < values.length; i++) {
    prev = values[i]! * k + prev * (1 - k)
    out[i] = prev
  }
  return out
}

/** Session Volume-Weighted Average Price across the visible OHLCV candles. */
export function computeVWAP(candles: readonly OhlcvCandle[]): (number | null)[] {
  const out: (number | null)[] = []
  let cumPV = 0
  let cumV = 0
  for (const [, , high, low, close, volume] of candles) {
    const vol = Number.isFinite(volume) && volume > 0 ? volume : 0
    const typical = (high + low + close) / 3
    cumPV += typical * vol
    cumV += vol
    out.push(cumV > 0 ? cumPV / cumV : null)
  }
  return out
}
