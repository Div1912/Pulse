import { describe, expect, it } from 'vitest'

import { istDayStart, lossLimitReached, realizedToday, type TimedTrade } from './loss-limit'

// 13 Dec 2026 12:00 IST = 06:30 UTC
const now = Date.UTC(2026, 11, 13, 6, 30)
const HOUR = 3_600_000
const t = (side: 'buy' | 'sell', usd: number, tokens: number, hoursAgo: number, mint = 'A'): TimedTrade => ({
  at: now - hoursAgo * HOUR,
  mint,
  side,
  symbol: mint,
  tokens,
  usd,
})

describe('istDayStart', () => {
  it('is midnight IST (18:30 UTC the day before)', () => {
    expect(istDayStart(now)).toBe(Date.UTC(2026, 11, 12, 18, 30))
  })
})

describe('realizedToday', () => {
  it('counts the loss on a sell made today against the average cost', () => {
    // bought 100 tokens for $20 yesterday, sold half today for $6 (cost of half = $10)
    expect(realizedToday([t('buy', 20, 100, 30), t('sell', 6, 50, 1)], now)).toBeCloseTo(-4, 9)
  })
  it('ignores sells from before today and open positions', () => {
    expect(realizedToday([t('buy', 20, 100, 30), t('sell', 1, 50, 20)], now)).toBe(0)
    expect(realizedToday([t('buy', 20, 100, 1)], now)).toBe(0)
  })
  it('nets wins and losses across tokens', () => {
    const trades = [
      t('buy', 10, 10, 3, 'A'),
      t('sell', 4, 10, 2, 'A'),
      t('buy', 10, 10, 3, 'B'),
      t('sell', 13, 10, 2, 'B'),
    ]
    expect(realizedToday(trades, now)).toBeCloseTo(-3, 9)
  })
})

describe('lossLimitReached', () => {
  const trades = [t('buy', 20, 100, 3), t('sell', 8, 100, 1)] // −$12 today
  it('triggers at or above the limit', () => {
    expect(lossLimitReached(trades, 12, now)).toBe(true)
    expect(lossLimitReached(trades, 20, now)).toBe(false)
  })
  it('is off for null or zero', () => {
    expect(lossLimitReached(trades, null, now)).toBe(false)
    expect(lossLimitReached(trades, 0, now)).toBe(false)
  })
})
