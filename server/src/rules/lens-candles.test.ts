import { describe, expect, it } from 'vitest'

import type { LensCandle } from './lens'
import { collectMinuteCandles, minuteWindows } from './lens-candles'

const row = (ts: number): LensCandle => [ts, 1, 2, 0.5, 1.5, 10]

/** A fake provider: every minute in [startSec, endSec) has a candle, returned newest-first, `before` exclusive. */
function provider(
  startSec: number,
  endSec: number,
  opts: { inclusive?: boolean; skip?: (ts: number) => boolean } = {},
) {
  const calls: Array<{ before: number; limit: number }> = []
  const fetchPage = async (before: number, limit: number) => {
    calls.push({ before, limit })
    const out: LensCandle[] = []
    for (let ts = endSec - 60; ts >= startSec && out.length < limit; ts -= 60) {
      if (opts.skip?.(ts)) continue
      if (opts.inclusive ? ts <= before : ts < before) out.push(row(ts))
    }
    return out
  }
  return { calls, fetchPage }
}

describe('collectMinuteCandles', () => {
  it('walks back page by page and covers 48 h at one-minute resolution', async () => {
    const to = 1_700_172_800
    const from = to - 48 * 3600
    const p = provider(from - 7200, to + 60)
    const res = await collectMinuteCandles(p.fetchPage, from, to)
    expect(res.complete).toBe(true)
    expect(res.pages).toBe(3) // 2,881 minutes at 1,000 per page
    expect(res.candles).toHaveLength(2881)
    expect(res.candles[0]![0]).toBe(from)
    expect(res.candles.at(-1)![0]).toBe(to)
    for (let i = 1; i < res.candles.length; i++) expect(res.candles[i]![0] - res.candles[i - 1]![0]).toBe(60)
  })

  it('de-duplicates candles when the bound is inclusive', async () => {
    const to = 1_700_010_000
    const from = to - 3 * 3600
    const p = provider(from, to + 60, { inclusive: true })
    const res = await collectMinuteCandles(p.fetchPage, from, to, 5, 100)
    const times = res.candles.map((x) => x[0])
    expect(new Set(times).size).toBe(times.length)
    expect(times).toHaveLength(181)
  })

  it('treats minutes without trades as normal and still finishes', async () => {
    const to = 1_700_010_000
    const from = to - 3600
    const p = provider(from - 3600, to + 60, { skip: (ts) => ts % 300 !== 0 })
    const res = await collectMinuteCandles(p.fetchPage, from, to, 5, 20)
    expect(res.complete).toBe(true)
    expect(res.candles.every((x) => x[0] % 300 === 0)).toBe(true)
    expect(res.candles[0]![0]).toBeGreaterThanOrEqual(from)
  })

  it('reports an incomplete walk when the page cap stops it before the start', async () => {
    const to = 1_700_172_800
    const from = to - 48 * 3600
    const p = provider(from - 7200, to + 60)
    const res = await collectMinuteCandles(p.fetchPage, from, to, 2)
    expect(res.complete).toBe(false)
    expect(res.pages).toBe(2)
    expect(res.candles.at(-1)![0]).toBe(to)
  })

  it('stops when the provider has nothing older, and when it makes no progress', async () => {
    const to = 1_700_010_000
    const p = provider(to - 600, to + 60)
    const short = await collectMinuteCandles(p.fetchPage, to - 3600, to)
    expect(short.complete).toBe(true)
    expect(short.candles).toHaveLength(11)

    let n = 0
    const stuck = await collectMinuteCandles(
      async () => {
        n++
        return [row(to)]
      },
      to - 3600,
      to,
      5,
      1,
    )
    expect(stuck.complete).toBe(true)
    expect(n).toBeLessThanOrEqual(2)
  })

  it('asks only for what is still missing', async () => {
    const to = 1_700_010_000
    const p = provider(to - 7200, to + 60)
    await collectMinuteCandles(p.fetchPage, to - 600, to)
    expect(p.calls).toHaveLength(1)
    expect(p.calls[0]!.limit).toBeLessThan(20)
  })
})

describe('minuteWindows', () => {
  it('splits a span into windows no longer than the cap, with no gap between them', () => {
    const w = minuteWindows(0, 48 * 3600, 2400)
    expect(w.length).toBe(2)
    expect(w[0]![0]).toBe(0)
    expect(w.at(-1)![1]).toBe(48 * 3600)
    for (const [a, b] of w) expect((b - a) / 60).toBeLessThanOrEqual(2400)
    expect(w[1]![0] - w[0]![1]).toBeLessThanOrEqual(60)
  })
})
