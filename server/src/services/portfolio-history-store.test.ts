import { describe, expect, it } from 'vitest'

import { getPortfolioHistory, recordPortfolioSnapshot, resetPortfolioHistoryStore } from './portfolio-history-store'

describe('portfolio-history-store (H1)', () => {
  it('stores one snapshot per UTC day, updates same day in place, and sorts chronologically', () => {
    resetPortfolioHistoryStore()
    const wallet = 'Wallet1111111111111111111111111111111111111'
    recordPortfolioSnapshot(wallet, 100.5, Date.parse('2026-12-13T10:00:00Z'))
    recordPortfolioSnapshot(wallet, 112.25, Date.parse('2026-12-14T10:00:00Z'))
    recordPortfolioSnapshot(wallet, 118.75, Date.parse('2026-12-14T18:00:00Z'))

    const points = getPortfolioHistory(wallet)
    expect(points).toHaveLength(2)
    expect(points[0]).toMatchObject({ day: '2026-12-13', totalValueUsd: 100.5 })
    expect(points[1]).toMatchObject({ day: '2026-12-14', totalValueUsd: 118.75 })
  })
})
