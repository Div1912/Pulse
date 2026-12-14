import type { LensCandle } from './lens'

export const MINUTE_SEC = 60

export interface CandleCollection {
  candles: LensCandle[]
  /** False only when the page limit stopped the walk before it reached `fromSec`. */
  complete: boolean
  pages: number
}

/**
 * Collects 1-minute candles in [fromSec, toSec] by walking backwards through pages (CoinGecko's `before_timestamp`).
 * Minutes with no trades are not returned by the provider, so a short page is normal; the walk ends when a page reaches
 * `fromSec`, when the provider has nothing older, or at `maxPages`. Pages may overlap by a candle (the bound is not
 * documented as inclusive or exclusive), so candles are de-duplicated by open time.
 */
export async function collectMinuteCandles(
  fetchPage: (beforeSec: number, limit: number) => Promise<LensCandle[]>,
  fromSec: number,
  toSec: number,
  maxPages = 5,
  pageSize = 1000,
): Promise<CandleCollection> {
  const byTime = new Map<number, LensCandle>()
  let before = toSec + MINUTE_SEC
  let pages = 0
  let complete = false

  while (pages < maxPages) {
    const limit = Math.max(1, Math.min(pageSize, Math.ceil((before - fromSec) / MINUTE_SEC) + 2))
    const rows = await fetchPage(before, limit)
    pages++
    if (rows.length === 0) {
      complete = true
      break
    }
    let oldest = Infinity
    for (const row of rows) {
      oldest = Math.min(oldest, row[0])
      byTime.set(row[0], row)
    }
    if (oldest <= fromSec || rows.length < limit) {
      complete = true
      break
    }
    if (oldest >= before) {
      // The provider returned nothing older than the bound it was given; stop rather than loop.
      complete = true
      break
    }
    before = oldest
  }

  const candles = [...byTime.values()].filter((c) => c[0] >= fromSec && c[0] <= toSec).sort((a, b) => a[0] - b[0])
  return { candles, complete, pages }
}

/** Splits [fromSec, toSec] into windows of at most `windowMinutes` minutes, oldest first (for APIs capped per call). */
export function minuteWindows(fromSec: number, toSec: number, windowMinutes: number): Array<[number, number]> {
  const out: Array<[number, number]> = []
  const step = Math.max(1, Math.floor(windowMinutes)) * MINUTE_SEC
  for (let start = fromSec; start <= toSec; start += step) out.push([start, Math.min(toSec, start + step - MINUTE_SEC)])
  return out
}
