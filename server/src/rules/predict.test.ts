import { describe, expect, it } from 'vitest'

import {
  accuracyOf,
  canCall,
  decide,
  isDue,
  lockAt,
  nextCandleOpen,
  outcomeOf,
  pointsFor,
  shouldGiveUp,
  streakOf,
  toTimeframe,
  type Candle,
  type SettledCall,
} from './predict'

const MIN = 60_000
// 2026-12-13 10:07:30 UTC
const now = Date.UTC(2026, 11, 13, 10, 7, 30)

describe('nextCandleOpen', () => {
  it('aligns to UTC clock boundaries', () => {
    expect(nextCandleOpen(now, 1)).toBe(Date.UTC(2026, 11, 13, 10, 8, 0))
    expect(nextCandleOpen(now, 5)).toBe(Date.UTC(2026, 11, 13, 10, 10, 0))
    expect(nextCandleOpen(now, 10)).toBe(Date.UTC(2026, 11, 13, 10, 10, 0))
  })
  it('moves to the following candle exactly on a boundary', () => {
    const boundary = Date.UTC(2026, 11, 13, 10, 10, 0)
    expect(nextCandleOpen(boundary, 5)).toBe(boundary + 5 * MIN)
  })
})

describe('lock', () => {
  const open = Date.UTC(2026, 11, 13, 10, 10, 0)
  it('accepts a call up to 10 s before the open and refuses after', () => {
    expect(lockAt(open)).toBe(open - 10_000)
    expect(canCall(open - 10_000, open)).toBe(true)
    expect(canCall(open - 9_999, open)).toBe(false)
    expect(canCall(open + 1, open)).toBe(false)
  })
})

describe('settle timing', () => {
  const open = Date.UTC(2026, 11, 13, 10, 10, 0)
  it('is due 60 s after the candle closes, gives up after 10 min', () => {
    expect(isDue(open + 5 * MIN + 59_000, open, 5)).toBe(false)
    expect(isDue(open + 5 * MIN + 60_000, open, 5)).toBe(true)
    expect(shouldGiveUp(open + 5 * MIN + 10 * MIN - 1, open, 5)).toBe(false)
    expect(shouldGiveUp(open + 5 * MIN + 10 * MIN, open, 5)).toBe(true)
  })
})

describe('decide and outcomeOf', () => {
  it('compares close with open; equal is void', () => {
    expect(decide(1, 2)).toBe('up')
    expect(decide(2, 1)).toBe('down')
    expect(decide(1, 1)).toBe('void')
  })
  it('maps a call to won, lost or void', () => {
    expect(outcomeOf('up', 1, 2)).toBe('won')
    expect(outcomeOf('down', 1, 2)).toBe('lost')
    expect(outcomeOf('up', 1, 1)).toBe('void')
  })
})

describe('points', () => {
  it('10 for a win, doubled for Seeker Genesis, 0 otherwise', () => {
    expect(pointsFor('won', false)).toBe(10)
    expect(pointsFor('won', true)).toBe(20)
    expect(pointsFor('lost', true)).toBe(0)
    expect(pointsFor('void', false)).toBe(0)
  })
})

const call = (outcome: SettledCall['outcome'], candleOpen: number, tf: SettledCall['tf'] = 5): SettledCall => ({
  candleOpen,
  outcome,
  points: 0,
  tf,
})

describe('streakOf', () => {
  it('counts consecutive wins across timeframes and resets on a loss', () => {
    expect(streakOf([call('won', 1, 1), call('won', 2, 5), call('lost', 3), call('won', 4), call('won', 5)])).toBe(2)
  })
  it('leaves the streak unchanged on a void', () => {
    expect(streakOf([call('won', 1), call('void', 2), call('won', 3)])).toBe(2)
  })
})

describe('accuracyOf', () => {
  it('shows a percentage only after 10 settled calls on the timeframe', () => {
    const nine = Array.from({ length: 9 }, (_, i) => call('won', i))
    expect(accuracyOf(nine).find((a) => a.tf === 5)?.pct).toBeNull()
    const ten = [...nine, call('lost', 9)]
    expect(accuracyOf(ten).find((a) => a.tf === 5)).toEqual({ correct: 9, pct: 90, tf: 5, wrong: 1 })
  })
  it('ignores voids and keeps timeframes apart', () => {
    const calls = [...Array.from({ length: 10 }, (_, i) => call('won', i)), call('void', 20), call('lost', 21, 1)]
    expect(accuracyOf(calls).find((a) => a.tf === 5)?.pct).toBe(100)
    expect(accuracyOf(calls).find((a) => a.tf === 1)).toMatchObject({ pct: null, wrong: 1 })
  })
})

describe('toTimeframe', () => {
  const c = (ts: number, o: number, h: number, l: number, cl: number, v = 1): Candle => [ts, o, h, l, cl, v]
  it('returns 1 and 5 minute candles oldest first, unchanged', () => {
    expect(toTimeframe([c(300, 1, 2, 1, 2), c(0, 1, 1, 1, 1)], 5).map((x) => x[0])).toEqual([0, 300])
  })
  it('merges two 5-minute candles into one aligned 10-minute candle', () => {
    const merged = toTimeframe([c(600, 5, 9, 4, 6, 2), c(0, 1, 3, 0.5, 2, 1), c(300, 2, 4, 1, 3, 1)], 10)
    expect(merged).toEqual([
      [0, 1, 4, 0.5, 3, 2],
      [600, 5, 9, 4, 6, 2],
    ])
  })
})
