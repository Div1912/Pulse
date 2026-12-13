import { describe, expect, it } from 'vitest'

import { isWhale, whaleAlert } from './trade-alerts'

describe('whale trade alerts', () => {
  it('needs $10k and 2% of the pool', () => {
    expect(isWhale(25_000, 500_000)).toBe(true)
    expect(isWhale(25_000, 5_000_000)).toBe(false)
    expect(isWhale(9_000, 100_000)).toBe(false)
    expect(isWhale(12_000, null)).toBe(true)
  })

  it('words a dump and a whale buy', () => {
    expect(whaleAlert({ heldUsd: 40, kind: 'sell', liquidityUsd: 500_000, symbol: 'KITE', volumeUsd: 25_000 })).toEqual(
      {
        caption: 'One sell · 5% of the pool · you hold $40',
        title: '$KITE whale sold $25k',
        type: 'whale_sell',
      },
    )
    expect(whaleAlert({ heldUsd: 1200, kind: 'buy', liquidityUsd: null, symbol: 'ZAP', volumeUsd: 12_400 }).title).toBe(
      '$ZAP whale bought $12.4k',
    )
  })
})
