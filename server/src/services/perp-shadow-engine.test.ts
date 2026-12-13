import { describe, expect, it, vi } from 'vitest'

import { scorePerpShadow, type PerpShadowRecord } from '../rules/perp-shadow'

const T0 = 1_800_000_000_000
const market = { makerFee: 0.0001, markPrice: 100, symbol: 'SOL', takerFee: 0.0005 }
const book = (mid: number) => ({ asks: [[mid + 0.1, 10]], at: Date.now(), bids: [[mid - 0.1, 10]], mid })
const store: PerpShadowRecord[] = []

vi.mock('./phoenix', () => ({
  bookNow: async () => book(100),
  fillOf: async () => ({ avgPrice: 100.1, feeUsd: 0.1, side: 'buy', size: 2, taker: true }),
  markNow: async () => 100.4,
  perpMarket: async () => market,
  printsBetween: async () => ({ complete: true, prints: [{ at: T0 + 5000, price: 99.8, size: 1 }] }),
}))
vi.mock('./perp-shadow-store', () => ({
  allPerpShadows: () => store,
  savePerpShadow: (r: PerpShadowRecord) => {
    const i = store.findIndex((x) => x.id === r.id)
    if (i >= 0) store[i] = r
    else store.push(r)
  },
}))

const { beginCapture, commitCapture, startPerpShadowEngine } = await import('./perp-shadow-engine')

describe('perp shadow engine', () => {
  it('records the arrival book, later book, marks, prints and the real fill', async () => {
    vi.useFakeTimers({ now: T0 })
    startPerpShadowEngine()
    expect(await beginCapture('r1', { kind: 'open', market: market as never, side: 'buy', size: 2, wallet: 'w' })).toBe(
      true,
    )
    commitCapture('r1', 'sig1')
    await vi.advanceTimersByTimeAsync(6 * 60_000)
    const r = store[0]!
    expect(r.signature).toBe('sig1')
    expect(typeof r.later).toBe('object')
    expect(r.mark1m).toBe(100.4)
    expect(r.mark5m).toBe(100.4)
    expect(typeof r.prints).toBe('object')
    expect(r.actual).toMatchObject({ avgPrice: 100.1, verified: true })
    const s = scorePerpShadow(r)
    expect(s.done).toBe(true)
    // 1 unit filled maker by the print through 99.9, the other unit crossed at 100.1 on the 30 s book.
    expect(s.makerFirst.status).toBe('partial')
    expect(s.actual.costUsd).toBeCloseTo(0.2 + 0.1)
    vi.useRealTimers()
  })
})
