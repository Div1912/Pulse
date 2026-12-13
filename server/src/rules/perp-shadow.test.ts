import { describe, expect, it } from 'vitest'

import {
  advisePerps,
  costOf,
  makerFirst,
  medianWithRange,
  scorePerpShadow,
  walk,
  type Book,
  type PerpShadowRecord,
} from './perp-shadow'

const T = 1_700_000_000_000
const book: Book = {
  asks: [
    [100.1, 1],
    [100.2, 2],
  ],
  at: T,
  bids: [
    [99.9, 1],
    [99.8, 2],
  ],
  mid: 100,
}
const later: Book = { ...book, asks: [[100.3, 5]], at: T + 30_000, bids: [[100.1, 5]], mid: 100.2 }
const fees = { maker: 0.0001, taker: 0.0005 }

describe('perp shadow', () => {
  it('walks the book and fails when it is too thin', () => {
    const f = walk(book, 'buy', 2, 0.0005)
    expect(f?.avgPrice).toBeCloseTo(100.15)
    expect(costOf('buy', f!, 100)).toBeCloseTo(0.3 + 200.3 * 0.0005)
    expect(walk(book, 'buy', 4, 0)).toBeNull()
  })

  it('fills maker-first only on prints strictly through, in part, then crosses at timeout', () => {
    const w = { from: T, to: T + 30_000 }
    const prints = [
      { at: T + 1000, price: 99.9, size: 5 }, // at the price: not counted
      { at: T + 2000, price: 99.85, size: 0.5 }, // through: counted
      { at: T + 40_000, price: 99, size: 5 }, // after the window
    ]
    const r = makerFirst('buy', 2, 99.9, prints, w, later, fees)
    expect(r?.status).toBe('partial')
    expect(r?.makerSize).toBeCloseTo(0.5)
    // 0.5 at 99.9 + 1.5 at 100.3
    expect(r?.fill?.avgPrice).toBeCloseTo((0.5 * 99.9 + 1.5 * 100.3) / 2)
    expect(makerFirst('buy', 2, 99.9, prints, w, null, fees)).toBeNull()
    expect(makerFirst('sell', 1, 100.1, [{ at: T + 5, price: 100.2, size: 3 }], w, null, fees)?.status).toBe('full')
  })

  const record = (over: Partial<PerpShadowRecord> = {}): PerpShadowRecord => ({
    actual: { avgPrice: 100.15, feeUsd: 0.1, size: 2, verified: true },
    arrival: book,
    fees,
    id: 'x',
    kind: 'open',
    later,
    mark1m: 100.2,
    mark5m: 100.5,
    prints: { complete: true, list: [{ at: T + 100, price: 99.8, size: 5 }] },
    side: 'buy',
    signature: 's',
    size: 2,
    symbol: 'SOL',
    wallet: 'w',
    ...over,
  })

  it('scores every method with markouts', () => {
    const s = scorePerpShadow(record())
    expect(s.done && s.verified).toBe(true)
    expect(s.makerFirst.status).toBe('full')
    expect(s.makerFirst.costUsd).toBeCloseTo(-0.2 + 2 * 99.9 * 0.0001)
    expect(s.makerFirst.markout5mUsd).toBeCloseTo((100.5 - 99.9) * 2)
    expect(s.split.costUsd).not.toBeNull()
    expect(s.actual.adjustedUsd).toBeCloseTo(0.3 + 0.1 - 0.7)
  })

  it('reports missing data instead of guessing', () => {
    const s = scorePerpShadow(record({ actual: 'missing', later: 'missing', prints: 'missing' }))
    expect(s.verified).toBe(false)
    expect(s.split.costUsd).toBeNull()
    expect(s.makerFirst.costUsd).toBeNull()
    expect(s.makerFirst.note).toMatch(/missing/)
    expect(scorePerpShadow(record({ mark5m: undefined })).done).toBe(false)
  })

  it('advises only after 20 verified trades and only when the range is above zero', () => {
    const one = scorePerpShadow(record())
    expect(advisePerps([one]).method).toBeNull()
    const many = advisePerps(Array.from({ length: 20 }, () => one))
    expect(many.method).toBe('maker_first')
    expect(many.rangeUsd?.[0]).toBeGreaterThan(0)
    const mixed = Array.from({ length: 20 }, (_, i) =>
      scorePerpShadow(record({ mark5m: i % 2 ? 100.5 : 95, prints: { complete: true, list: [] } })),
    )
    expect(advisePerps(mixed).method === null || advisePerps(mixed).rangeUsd![0] > 0).toBe(true)
  })

  it('gives a stable bootstrap range around the median', () => {
    const r = medianWithRange([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(r.median).toBe(5.5)
    expect(r.low).toBeLessThanOrEqual(5.5)
    expect(r.high).toBeGreaterThanOrEqual(5.5)
    expect(medianWithRange([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual(r)
  })
})
