import { describe, expect, it } from 'vitest'

import type { LensJournalEntry } from '../api-types'
import { buildWeeklyDisciplineReport, computeRMultiple, enrichJournalOutcome } from './lens-journal'

const NOW = 1_700_000_000_000

function row(over: Partial<LensJournalEntry>): LensJournalEntry {
  return {
    arrivalPlan: { entryUsd: 100, exitUsd: 110, pnlUsd: 20, state: 'tp' },
    arrivalPriceUsd: 100,
    arrivalRR: 2,
    callerPlan: { entryUsd: 100, exitUsd: 110, pnlUsd: 20, state: 'tp' },
    createdAt: NOW - 3_600_000,
    decision: 'confirmed',
    draft: {
      activeTargetIndex: 0,
      callerLeverage: null,
      entry: 100,
      parseConfidence: 'high',
      side: 'long',
      signalTimestampMs: NOW - 4_000_000,
      sourceTag: '@alice',
      stopLoss: 95,
      symbolOrMint: 'SOL',
      targets: [110],
    },
    id: 'j1',
    mint: 'So11111111111111111111111111111111111111112',
    notified: false,
    notionalUsd: 200,
    originalRR: 2,
    perpSymbol: null,
    practiceId: null,
    resolvedAt: NOW - 1_000_000,
    riskBudgetUsd: 10,
    savedBySkipUsd: null,
    symbol: 'SOL',
    txSignature: 'sig-1',
    userOutcomeNote: null,
    venue: 'spot',
    wasLateAtImport: false,
    ...over,
  }
}

describe('lens-journal (J1, J3)', () => {
  it('computes exact R-multiples for long/short wins and stops', () => {
    expect(computeRMultiple({ entryUsd: 100, exitUsd: 110, side: 'long', stopLossUsd: 95 })).toBe(2)
    expect(computeRMultiple({ entryUsd: 100, exitUsd: 95, side: 'long', stopLossUsd: 95 })).toBe(-1)
    expect(computeRMultiple({ entryUsd: 100, exitUsd: 90, side: 'short', stopLossUsd: 105 })).toBe(2)
    expect(
      computeRMultiple({
        entryUsd: 100,
        exitUsd: null,
        pnlUsd: -5,
        riskBudgetUsd: 10,
        side: 'long',
        stopLossUsd: null,
      }),
    ).toBe(-0.5)
  })

  it('enriches journal entries and computes 7-day weekly discipline report', () => {
    const entries = [
      enrichJournalOutcome(row({ id: 'a' })),
      enrichJournalOutcome(
        row({
          arrivalPlan: { entryUsd: 100, exitUsd: 95, pnlUsd: -10, state: 'sl' },
          decision: 'skipped',
          id: 'b',
          savedBySkipUsd: 10,
        }),
      ),
      row({ createdAt: NOW - 14 * 86_400_000, id: 'old' }),
    ]
    expect(entries[0]?.reconciledR).toBe(2)
    const report = buildWeeklyDisciplineReport(entries, NOW)
    expect(report.totalSetups).toBe(2)
    expect(report.followedCount).toBe(1)
    expect(report.skippedCount).toBe(1)
    expect(report.savedBySkipUsd).toBe(10)
    expect(report.avgR).toBe(2)
    expect(report.disciplineScore).toBeGreaterThanOrEqual(80)
  })
})
