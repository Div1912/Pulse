import { describe, expect, it } from 'vitest'

import type { Trade } from './late'
import { profileTrades } from './wallet-profile'

const t = (wallet: string, kind: 'buy' | 'sell', priceUsd: number, volumeUsd: number, at: number): Trade => ({
  at,
  kind,
  priceUsd,
  volumeUsd,
  wallet,
})

describe('profileTrades', () => {
  const all = [
    t('w', 'buy', 1, 100, 1),
    t('w', 'buy', 2, 100, 2),
    t('other', 'buy', 5, 900, 3),
    t('w', 'sell', 3, 100, 4),
  ]

  it('keeps only this wallet, newest first', () => {
    const out = profileTrades(all, 'w', 3)
    expect(out.map((x) => x.at)).toEqual([4, 2, 1])
  })

  it('measures buys against the wallet average entry and its sold share', () => {
    const out = profileTrades(all, 'w', 3)
    // bought 100 + 50 tokens at an average of 200/150 = 1.3333; now 3 → +125 %
    expect(out[1]?.latePct).toBeCloseTo(125, 5)
    // sold 33.33 of 150 tokens = 22 %
    expect(out[1]?.soldPct).toBe(22)
  })

  it('leaves late and sold empty for sells and when there is no price', () => {
    const out = profileTrades(all, 'w', null)
    expect(out[0]).toMatchObject({ kind: 'sell', latePct: null, soldPct: null })
    expect(out[1]?.latePct).toBeNull()
  })
})
