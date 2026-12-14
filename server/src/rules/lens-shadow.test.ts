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

describe('Skip & Track stats', () => {
  const t0 = 1_700_000_000

  it('records which level hit first, when, the biggest moves and what the trade would have made', () => {
    const candles: LensCandle[] = [c(t0 + 60, 106, 107.5, 104, 105), c(t0 + 180, 105, 111.5, 105, 110.5)]
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 240) * 1000)
    expect(res.entry.arrivalPlan.state).toBe('tp')
    expect(res.entry.arrivalPlan.atMs).toBe((t0 + 180) * 1000)
    const track = res.entry.track!
    expect(track.hypotheticalFinal).toBe(true)
    expect(track.hypotheticalUsd).toBeCloseTo(((110 - 106) / 106) * 96.36, 1)
    // measured from the $106 arrival price: best 111.5, worst 104
    expect(track.maxFavorablePct).toBeCloseTo(5.2, 1)
    expect(track.maxAdversePct).toBeCloseTo(1.9, 1)
    expect(res.alert?.caption).toContain('Target hit first')
    expect(res.alert?.caption).toContain("You'd have made")
    expect(res.alert?.caption).toContain('Best +5.2%')
  })

  it('keeps watching with a live hypothetical P&L and no notification yet', () => {
    const candles: LensCandle[] = [c(t0 + 60, 106, 107, 104.5, 105)]
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 120) * 1000)
    expect(res.entry.arrivalPlan.state).toBe('pending')
    expect(res.entry.track?.hypotheticalFinal).toBe(false)
    expect(res.entry.track?.hypotheticalUsd).toBeCloseTo(((105 - 106) / 106) * 96.36, 1)
    expect(res.alert).toBeNull()
    expect(res.changed).toBe(true)
  })

  it('keeps the running maxima when the candle window no longer contains them, and ignores moves after the hit', () => {
    const first = resolveLensEntry(baseEntry(), [c(t0 + 60, 106, 109, 100, 101)], (t0 + 120) * 1000)
    const second = resolveLensEntry(first.entry, [c(t0 + 180, 101, 102, 100.5, 101.5)], (t0 + 240) * 1000)
    expect(second.entry.track?.maxFavorablePct).toBeCloseTo(2.8, 1)
    expect(second.entry.track?.maxAdversePct).toBeCloseTo(5.7, 1)

    const hit = resolveLensEntry(
      baseEntry(),
      [c(t0 + 60, 106, 107, 94.5, 95), c(t0 + 120, 95, 140, 95, 139)],
      (t0 + 180) * 1000,
    )
    expect(hit.entry.arrivalPlan.state).toBe('sl')
    expect(hit.entry.track?.maxFavorablePct).toBeCloseTo(0.9, 1) // the spike to 140 came after the stop-loss
  })

  it('notifies once when 48h ends with neither level hit', () => {
    const candles: LensCandle[] = [c(t0 + 300, 106, 108, 104, 107)]
    const res = resolveLensEntry(baseEntry(), candles, t0 * 1000 + LENS_EXPIRY_MS + 1000)
    expect(res.entry.arrivalPlan.state).toBe('expired')
    expect(res.alert?.title).toBe('SOL setup closed with no hit')
    expect(res.alert?.caption).toContain('Neither target nor stop-loss')
    const again = resolveLensEntry(res.entry, candles, t0 * 1000 + LENS_EXPIRY_MS + 2000)
    expect(again.alert).toBeNull()
  })
})
