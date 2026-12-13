import { describe, expect, it } from 'vitest'

import {
  adviseShadow,
  costOf,
  limitOutcome,
  limitPriceFor,
  scoreShadow,
  type Candle,
  type ShadowRecord,
} from './shadow'

const T = 1_700_000_000_000
const base: ShadowRecord = {
  amountRaw: '100000000',
  arrivalPrice: 1,
  at: T,
  decimals: 6,
  id: 'x',
  inputMint: 'usdc',
  jupFeeBps: 10,
  limitPrice: limitPriceFor('buy', 1),
  mint: 'm',
  outputMint: 'm',
  payIn: 'usdc',
  pool: 'p',
  side: 'buy',
  signature: null,
  symbol: 'TST',
  tokens: 99,
  usd: 100,
  wallet: 'w',
}
const candle = (min: number, low: number, high = 1.01): Candle => [T / 1000 + min * 60, 1, high, low, 1, 10]

describe('shadow', () => {
  it('measures cost against the arrival price for both sides', () => {
    expect(costOf('buy', { tokens: 99, usd: 100 }, 1)).toBeCloseTo(1)
    expect(costOf('sell', { tokens: 100, usd: 99 }, 1)).toBeCloseTo(1)
  })

  it('needs the price to trade through the limit, inside the window', () => {
    const lim = 0.997
    const to = T + 15 * 60_000
    expect(limitOutcome('buy', lim, [candle(3, 0.99), candle(14, 1)], T, to)).toBe('filled')
    expect(limitOutcome('buy', lim, [candle(3, 0.997), candle(14, 1)], T, to)).toBe('not_filled')
    expect(limitOutcome('buy', lim, [candle(-1, 0.9), candle(14, 1)], T, to)).toBe('not_filled')
    expect(limitOutcome('buy', lim, [candle(3, 1)], T, to)).toBe('unknown')
    expect(limitOutcome('sell', 1.003, [candle(2, 1, 1.01), candle(14, 1)], T, to)).toBe('filled')
  })

  it('scores a finished trade and picks the cheapest method', () => {
    const s = scoreShadow({
      ...base,
      limit: 'filled',
      split1: { tokens: 49.6, usd: 50 },
      split2: { tokens: 49.7, usd: 50 },
    })
    expect(s.done).toBe(true)
    expect(s.market).toBeCloseTo(1)
    // 100 * (1 - 1/0.997) + 100 * 0.002 = -0.10 (a 0.1% gain after fees)
    expect(s.limit.cost).toBeCloseTo(-0.1009, 3)
    expect(s.split.cost).toBeCloseTo(0.7)
    expect(s.best).toBe('limit')
    expect(s.saving).toBeCloseTo(1.1009, 3)
  })

  it('uses the later market quote when the limit would not fill, and waits for missing steps', () => {
    const pending = scoreShadow({ ...base, limit: 'not_filled', split1: 'missed' })
    expect(pending.done).toBe(false)
    expect(pending.best).toBeNull()
    const s = scoreShadow({ ...base, fallback: { tokens: 98, usd: 100 }, limit: 'not_filled', split1: 'missed' })
    expect(s.done).toBe(true)
    expect(s.limit.cost).toBeCloseTo(2)
    expect(s.split.status).toBe('missed')
    expect(s.best).toBe('market')
    expect(s.saving).toBe(0)
  })

  it('gives no advice before 20 scored trades', () => {
    const one = scoreShadow({ ...base, fallback: 'missed', limit: 'filled', split1: 'missed' })
    expect(adviseShadow([one]).method).toBeNull()
    const many = adviseShadow(Array.from({ length: 20 }, () => one))
    expect(many.method).toBe('limit')
    expect(many.limitFillPct).toBe(100)
    expect(many.medianSaving).toBeCloseTo(1.1009, 3)
  })
})
