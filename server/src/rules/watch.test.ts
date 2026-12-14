import { describe, expect, it } from 'vitest'

import type { WatchTarget } from '../api-types'
import { computeWatchSnapshot, distancePctToLevel, formatRemaining, shouldPushWatchUpdate } from './watch'

const PERP_TARGET: WatchTarget = {
  entryPrice: 100,
  fundingAlert: true,
  fundingDailyUsd: 1.45,
  fundingPaidUsd: 0.4,
  kind: 'perp',
  leverage: 5,
  liquidationPrice: 82,
  marginUsd: 100,
  mint: null,
  perpSymbol: 'SOL',
  quantity: 5,
  side: 'long',
  stopLoss: 94,
  symbol: 'SOL',
  takeProfit: 112,
  targetId: 'SOL:0',
}

describe('Trade Watch rules', () => {
  it('computes P&L, SL/TP/liquidation distances, funding warning, and progress', () => {
    const snap = computeWatchSnapshot(PERP_TARGET, 104, {
      evaluatedAt: 1_000,
      expiresAt: 1_000 + 45 * 60_000,
    })
    // (104 - 100) * 5 - 0.40 = 19.60 USD on 100 margin (+19.6%)
    expect(snap.pnlUsd).toBeCloseTo(19.6, 5)
    expect(snap.pnlPct).toBeCloseTo(19.6, 5)
    expect(snap.slDistancePct).toBeCloseTo(((104 - 94) / 104) * 100, 4)
    expect(snap.tpDistancePct).toBeCloseTo(((112 - 104) / 104) * 100, 4)
    expect(snap.liqDistancePct).toBeCloseTo(((104 - 82) / 104) * 100, 4)
    expect(snap.fundingWarning).toContain('$1.45/d')
    expect(snap.urgency).toBe('warning') // funding alert raises warning
    expect(snap.title).toContain('SOL Long 5x')
    expect(snap.title).toContain('+$19.60')
    expect(snap.body).toContain('45m left')
    expect(snap.progressPct).toBeGreaterThan(50)
  })

  it('flags critical urgency near liquidation and computes short distances properly', () => {
    expect(distancePctToLevel('short', 95, 100, 'liq')).toBeCloseTo((5 / 95) * 100, 4)
    expect(distancePctToLevel('short', 95, 90, 'tp')).toBeCloseTo((5 / 95) * 100, 4)

    const nearLiq = computeWatchSnapshot({ ...PERP_TARGET, fundingAlert: false }, 85, {
      evaluatedAt: 1_000,
      expiresAt: 61_000,
    })
    expect(nearLiq.nearLiq).toBe(true)
    expect(nearLiq.urgency).toBe('critical')
    expect(nearLiq.title).toContain('LIQ RISK')
  })

  it('throttles push updates to urgency changes, >=1% moves, or 3m intervals', () => {
    const baseTarget: WatchTarget = { ...PERP_TARGET, fundingAlert: false }
    const s1 = computeWatchSnapshot(baseTarget, 100, { evaluatedAt: 1_000 })
    const sSmallMove = computeWatchSnapshot(baseTarget, 100.4, { evaluatedAt: 31_000 })
    const sBigMove = computeWatchSnapshot(baseTarget, 101.2, { evaluatedAt: 31_000 })
    const sNearTp = computeWatchSnapshot(baseTarget, 110.5, { evaluatedAt: 20_000 })

    expect(shouldPushWatchUpdate(s1, sSmallMove, 1_000, 31_000)).toBe(false)
    expect(shouldPushWatchUpdate(s1, sBigMove, 1_000, 31_000)).toBe(true)
    expect(shouldPushWatchUpdate(s1, sSmallMove, 1_000, 182_000)).toBe(true)
    expect(shouldPushWatchUpdate(s1, sNearTp, 1_000, 20_000)).toBe(true)
    expect(formatRemaining(1_000 + 95 * 60_000, 1_000)).toBe('1h 35m left')
  })
})
