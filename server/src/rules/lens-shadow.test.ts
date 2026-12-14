import { describe, expect, it } from 'vitest'

import type { LensJournalEntry } from '../api-types'
import type { LensCandle } from './lens'
import { LENS_EXPIRY_MS, resolveLensEntry } from './lens-shadow'

const baseEntry = (overrides: Partial<LensJournalEntry> = {}): LensJournalEntry => ({
  arrivalPlan: { entryUsd: 106, exitUsd: null, pnlUsd: null, state: 'pending' },
  arrivalPriceUsd: 106,
  arrivalRR: 4 / 11,
  callerPlan: { entryUsd: 100, exitUsd: null, pnlUsd: null, state: 'pending' },
  createdAt: 1_700_000_000_000,
  decision: 'skipped',
  draft: {
    activeTargetIndex: 0,
    callerLeverage: null,
    entry: 100,
    parseConfidence: 'high',
    side: 'long',
    signalTimestampMs: null,
    sourceTag: '@alpha_caller',
    stopLoss: 95,
    symbolOrMint: 'SOL',
    targets: [110],
  },
  id: 'entry-1',
  mint: 'So11111111111111111111111111111111111111112',
  notified: false,
  notionalUsd: 96.36, // ~$10 risk from $106 to $95
  originalRR: 2,
  perpSymbol: 'SOL-PERP',
  practiceId: null,
  resolvedAt: null,
  riskBudgetUsd: 10,
  savedBySkipUsd: null,
  symbol: 'SOL',
  txSignature: null,
  userOutcomeNote: null,
  venue: 'perp',
  wasLateAtImport: true,
  ...overrides,
})

const c = (tsSec: number, o: number, h: number, l: number, cl: number): LensCandle => [tsSec, o, h, l, cl, 100]

describe('resolveLensEntry', () => {
  const t0 = 1_700_000_000

  it('rewards a good skip with savedBySkipUsd and alert when late setup hits SL', () => {
    const candles: LensCandle[] = [c(t0 + 60, 106, 107, 103, 104), c(t0 + 180, 104, 104.5, 94.6, 95)]
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 240) * 1000)
    expect(res.changed).toBe(true)
    expect(res.entry.arrivalPlan.state).toBe('sl')
    expect(res.entry.callerPlan.state).toBe('sl')
    expect(res.entry.savedBySkipUsd).toBeCloseTo(10, 1)
    expect(res.alert?.title).toBe('Good skip on SOL')
    expect(res.entry.resolvedAt).not.toBeNull()
  })

  it('reports honestly when a skipped setup reaches TP without cherry-picking', () => {
    const candles: LensCandle[] = [c(t0 + 120, 106, 111.5, 105.8, 110.5)]
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 180) * 1000)
    expect(res.entry.arrivalPlan.state).toBe('tp')
    expect(res.entry.savedBySkipUsd).toBe(0)
    expect(res.entry.userOutcomeNote).toContain('without you')
    expect(res.alert?.title).toBe('SOL setup hit target')
  })

  it('marks waiting limit order not_triggered when 48h passes without touching entry', () => {
    const waiting = baseEntry({
      arrivalPriceUsd: 106,
      decision: 'limit',
      wasLateAtImport: false, // suppose caller posted pullback entry $100 that has not touched yet
    })
    const candles: LensCandle[] = [c(t0 + 300, 106, 108, 103, 105)]
    const res = resolveLensEntry(waiting, candles, t0 * 1000 + LENS_EXPIRY_MS + 1000)
    expect(res.entry.callerPlan.state).toBe('not_triggered')
    expect(res.entry.arrivalPlan.state).toBe('expired')
    expect(res.entry.userOutcomeNote).toContain('never filled')
  })
})
