import { describe, expect, it } from 'vitest'

import { buildSummary, isSummaryTime, istDay } from './summary'

const ist = (h: number, m = 0) => Date.UTC(2026, 11, 13, h, m) - 5.5 * 3_600_000

describe('summary time', () => {
  it('opens at 9:00 IST and closes at noon', () => {
    expect(isSummaryTime(ist(8, 59))).toBe(false)
    expect(isSummaryTime(ist(9, 0))).toBe(true)
    expect(isSummaryTime(ist(11, 59))).toBe(true)
    expect(isSummaryTime(ist(12, 0))).toBe(false)
  })
  it('names the IST day', () => {
    expect(istDay(ist(0, 5))).toBe('2026-12-13')
    expect(istDay(ist(23, 55))).toBe('2026-12-13')
  })
})

describe('buildSummary', () => {
  it('is null when nothing worth $1 is held', () => {
    expect(buildSummary([])).toBeNull()
    expect(buildSummary([{ change24hPct: 5, symbol: 'A', valueUsd: 0.5 }])).toBeNull()
  })
  it('reports total, 24 h move, best and weakest', () => {
    const out = buildSummary([
      { change24hPct: 100, symbol: 'AAA', valueUsd: 200 }, // was 100
      { change24hPct: -50, symbol: 'BBB', valueUsd: 50 }, // was 100
    ])
    expect(out?.title).toBe('Good morning · you hold $250')
    expect(out?.caption).toBe('+25.0% in 24 h · best AAA +100.0% · weakest BBB −50.0%')
  })
  it('still works without 24 h figures', () => {
    const out = buildSummary([{ change24hPct: null, symbol: 'AAA', valueUsd: 12.5 }])
    expect(out?.title).toBe('Good morning · you hold $12.50')
    expect(out?.caption).toBe('Open Pulse to see how your tokens are doing.')
  })
})
