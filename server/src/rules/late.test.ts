import { describe, expect, it } from 'vitest'

import { averageBuyPrice, latePct, lateTone, soldShare, type Trade } from './late'

const t = (kind: 'buy' | 'sell', priceUsd: number, volumeUsd: number, wallet = 'w'): Trade => ({
  at: 0,
  kind,
  priceUsd,
  volumeUsd,
  wallet,
})

describe('averageBuyPrice', () => {
  it('weights by tokens bought, not by number of trades', () => {
    // $100 at $1 = 100 tokens, $100 at $2 = 50 tokens → $200 / 150 tokens
    expect(averageBuyPrice([t('buy', 1, 100), t('buy', 2, 100)], 'w')).toBeCloseTo(200 / 150, 9)
  })
  it('ignores sells and other wallets, and is null with no buys', () => {
    expect(averageBuyPrice([t('sell', 1, 100), t('buy', 1, 100, 'other')], 'w')).toBeNull()
  })
})

describe('late meter', () => {
  it('computes the gap to entry', () => {
    expect(latePct(1.04, 1)).toBeCloseTo(4, 9)
    expect(latePct(0.9, 1)).toBeCloseTo(-10, 9)
  })
  it('colours at the 5 % and 20 % edges', () => {
    expect(lateTone(-4)).toBe('green')
    expect(lateTone(4.9)).toBe('green')
    expect(lateTone(5)).toBe('amber')
    expect(lateTone(20)).toBe('amber')
    expect(lateTone(20.1)).toBe('red')
  })
})

describe('soldShare', () => {
  it('is the share of bought tokens already sold, capped at 1', () => {
    expect(soldShare([t('buy', 1, 100), t('sell', 1, 60)], 'w')).toBeCloseTo(0.6, 9)
    expect(soldShare([t('buy', 1, 100), t('sell', 1, 500)], 'w')).toBe(1)
    expect(soldShare([t('sell', 1, 50)], 'w')).toBe(0)
  })
})
