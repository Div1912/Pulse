import { describe, expect, it } from 'vitest'

import { evaluateWatchedWalletTrade } from './watched-wallet-alerts'

describe('watched-wallet alerts (M3)', () => {
  const wallet = '7xQp111111111111111111111111111111111111f3Lm'
  const pref = { address: wallet, alertsEnabled: true, minUsd: 500, sides: 'buy' as const }

  it('fires once when buy is at or above minUsd and ignores duplicates', () => {
    const trade = { mint: 'mint1', side: 'buy' as const, symbol: 'BONK', txKey: 'tx1', volumeUsd: 750, wallet }
    const first = evaluateWatchedWalletTrade(pref, trade, false)
    expect(first.fire).toBe(true)
    expect(first.title).toContain('bought BONK')
    expect(evaluateWatchedWalletTrade(pref, trade, true).fire).toBe(false)
  })

  it('ignores trades below minUsd or on filtered-out side', () => {
    expect(
      evaluateWatchedWalletTrade(
        pref,
        { mint: 'm', side: 'buy', symbol: 'SOL', txKey: 't2', volumeUsd: 499, wallet },
        false,
      ).fire,
    ).toBe(false)
    expect(
      evaluateWatchedWalletTrade(
        pref,
        { mint: 'm', side: 'sell', symbol: 'SOL', txKey: 't3', volumeUsd: 1200, wallet },
        false,
      ).fire,
    ).toBe(false)
    expect(
      evaluateWatchedWalletTrade(
        { ...pref, sides: 'both' },
        { mint: 'm', side: 'sell', symbol: 'SOL', txKey: 't3', volumeUsd: 1200, wallet },
        false,
      ).fire,
    ).toBe(true)
  })
})
