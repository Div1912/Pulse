import { describe, expect, it } from 'vitest'

import type { LensJournalEntry } from '../api-types'
import type { LensCandle } from './lens'
import { LENS_EXPIRY_MS, lensScanRange, resolveLensEntry } from './lens-shadow'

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
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 420) * 1000)
    expect(res.changed).toBe(true)
    expect(res.entry.arrivalPlan.state).toBe('sl')
    expect(res.entry.callerPlan.state).toBe('sl')
    expect(res.entry.savedBySkipUsd).toBeCloseTo(10, 1)
    expect(res.alert?.title).toBe('Good skip on SOL')
    expect(res.entry.resolvedAt).not.toBeNull()
  })

  it('reports honestly when a skipped setup reaches TP without cherry-picking', () => {
    const candles: LensCandle[] = [c(t0 + 120, 106, 111.5, 105.8, 110.5)]
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 360) * 1000)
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
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 420) * 1000)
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
    const res = resolveLensEntry(baseEntry(), candles, (t0 + 300) * 1000)
    expect(res.entry.arrivalPlan.state).toBe('pending')
    expect(res.entry.track?.hypotheticalFinal).toBe(false)
    expect(res.entry.track?.hypotheticalUsd).toBeCloseTo(((105 - 106) / 106) * 96.36, 1)
    expect(res.alert).toBeNull()
    expect(res.changed).toBe(true)
  })

  it('keeps the running maxima when the candle window no longer contains them, and ignores moves after the hit', () => {
    const first = resolveLensEntry(baseEntry(), [c(t0 + 60, 106, 109, 100, 101)], (t0 + 300) * 1000)
    const second = resolveLensEntry(first.entry, [c(t0 + 180, 101, 102, 100.5, 101.5)], (t0 + 420) * 1000)
    expect(second.entry.track?.maxFavorablePct).toBeCloseTo(2.8, 1)
    expect(second.entry.track?.maxAdversePct).toBeCloseTo(5.7, 1)

    const hit = resolveLensEntry(
      baseEntry(),
      [c(t0 + 60, 106, 107, 94.5, 95), c(t0 + 120, 95, 140, 95, 139)],
      (t0 + 360) * 1000,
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

describe('same-candle TP and SL', () => {
  const t0 = 1_700_000_000
  const both = c(t0 + 60, 106, 111.5, 94.5, 100) // crosses 110 and 95 inside one minute

  it('labels the result ambiguous, assumes the stop-loss and claims no saving', () => {
    const res = resolveLensEntry(baseEntry(), [both], (t0 + 300) * 1000)
    expect(res.entry.arrivalPlan.state).toBe('sl')
    expect(res.entry.arrivalPlan.ambiguous).toBe(true)
    expect(res.entry.savedBySkipUsd).toBe(0)
    expect(res.entry.userOutcomeNote).toContain('same 1-minute candle')
    expect(res.entry.userOutcomeNote).toContain('No saving is claimed')
    expect(res.alert?.title).toBe('SOL setup: result unclear')
    expect(res.alert?.caption).toContain('stop-loss is assumed')
  })

  it('does not flag a stop-loss that was hit alone, or a target hit alone', () => {
    const sl = resolveLensEntry(baseEntry(), [c(t0 + 60, 106, 107, 94.5, 95)], (t0 + 300) * 1000)
    expect(sl.entry.arrivalPlan.ambiguous).toBeUndefined()
    const tp = resolveLensEntry(baseEntry(), [c(t0 + 60, 106, 111.5, 105.8, 110.5)], (t0 + 300) * 1000)
    expect(tp.entry.arrivalPlan.ambiguous).toBeUndefined()
  })

  it('calls an ambiguous import-time plan out in the journal note for a taken trade', () => {
    const res = resolveLensEntry(baseEntry({ decision: 'practice' }), [both], (t0 + 300) * 1000)
    expect(res.entry.userOutcomeNote).toContain('same 1-minute candle')
  })
})

describe('incremental 1-minute scanning', () => {
  const t0 = 1_700_000_000

  it('only reads closed candles and advances the checkpoint to the last settled minute', () => {
    const res = resolveLensEntry(
      baseEntry(),
      [c(t0 + 60, 106, 107, 104.5, 105), c(t0 + 120, 105, 140, 95, 100)],
      (t0 + 200) * 1000,
    )
    // At t0+200 the t0+120 candle has only been closed 20 s: it is not read yet.
    expect(res.entry.arrivalPlan.state).toBe('pending')
    // the newest closed-and-settled minute is the one starting before t0+20 s, i.e. before the t0+120 candle
    expect(res.entry.scan!.checkpointSec).toBeLessThan(t0 + 120)
    expect(res.entry.scan!.checkpointSec % 60).toBe(0)
    expect(res.entry.scan?.partial).toBe(false)
    const later = resolveLensEntry(res.entry, [c(t0 + 120, 105, 140, 95, 100)], (t0 + 420) * 1000)
    expect(later.entry.arrivalPlan.state).toBe('sl')
    expect(later.entry.arrivalPlan.ambiguous).toBe(true)
  })

  it('does not count a candle twice across ticks, and a re-run with the same input changes nothing', () => {
    const candles: LensCandle[] = [c(t0 + 60, 106, 107, 104, 105)]
    const first = resolveLensEntry(baseEntry(), candles, (t0 + 300) * 1000)
    const again = resolveLensEntry(first.entry, candles, (t0 + 300) * 1000)
    expect(again.changed).toBe(false)
    expect(again.entry.track?.maxAdversePct).toBe(first.entry.track?.maxAdversePct)
  })

  it('keeps a final result from an earlier tick and ignores later candles', () => {
    const first = resolveLensEntry(
      baseEntry({ decision: 'practice' }),
      [c(t0 + 60, 106, 107, 94.5, 95)],
      (t0 + 300) * 1000,
    )
    expect(first.entry.arrivalPlan.state).toBe('sl')
    const next = resolveLensEntry(first.entry, [c(t0 + 180, 95, 130, 95, 129)], (t0 + 420) * 1000)
    expect(next.entry.arrivalPlan.state).toBe('sl')
    expect(next.entry.track?.maxFavorablePct).toBe(first.entry.track?.maxFavorablePct)
  })

  it('remembers that a resting limit was touched, even when that candle is not fetched again', () => {
    const limit = baseEntry({ decision: 'limit', wasLateAtImport: false })
    const touched = resolveLensEntry(limit, [c(t0 + 60, 106, 106.5, 99.9, 101)], (t0 + 300) * 1000)
    expect(touched.entry.scan?.callerActive).toBe(true)
    const hit = resolveLensEntry(touched.entry, [c(t0 + 180, 101, 111, 101, 110.5)], (t0 + 420) * 1000)
    expect(hit.entry.callerPlan.state).toBe('tp')
  })

  it('flags a partial scan only when candles came back but the older part was not reached', () => {
    const failed = resolveLensEntry(baseEntry(), [], (t0 + 300) * 1000, { complete: false })
    expect(failed.entry.scan?.partial).toBe(false)
    const checkpoint = failed.entry.scan!.checkpointSec
    const gap = resolveLensEntry(failed.entry, [c(t0 + 180, 105, 106, 104, 105)], (t0 + 420) * 1000, {
      complete: false,
    })
    expect(gap.entry.scan?.partial).toBe(true)
    expect(gap.entry.scan!.checkpointSec).toBeGreaterThan(checkpoint)
  })

  it('asks only for candles after the checkpoint', () => {
    const entry = baseEntry({ scan: { callerActive: false, checkpointSec: 1_700_000_600, partial: false } })
    expect(lensScanRange(entry, 1_700_001_000_000).fromSec).toBe(1_700_000_660)
    expect(lensScanRange(baseEntry(), 1_700_001_000_000).fromSec).toBe(1_700_000_000 - 60)
  })
})

describe('gross and estimated net P&L', () => {
  const t0 = 1_700_000_000
  const tpCandle = c(t0 + 60, 106, 111.5, 105.8, 110.5)

  it('has only a gross figure when no costs were known', () => {
    const res = resolveLensEntry(baseEntry(), [tpCandle], (t0 + 300) * 1000)
    expect(res.entry.track?.pnlBasis).toBe('gross')
    expect(res.entry.track?.hypotheticalNetUsd).toBeNull()
    expect(res.alert?.caption).toContain('before costs')
  })

  it('subtracts the costs estimated when saved, and keeps the gross number visible', () => {
    const res = resolveLensEntry(baseEntry({ estimatedCostsUsd: 1.5 }), [tpCandle], (t0 + 300) * 1000)
    const gross = ((110 - 106) / 106) * 96.36
    expect(res.entry.track?.hypotheticalUsd).toBeCloseTo(gross, 1)
    expect(res.entry.track?.hypotheticalNetUsd).toBeCloseTo(gross - 1.5, 1)
    expect(res.entry.track?.pnlBasis).toBe('estimated_net')
    expect(res.alert?.caption).toContain('after estimated costs')
  })

  it('credits a skip with the estimated net loss avoided, and says so', () => {
    const res = resolveLensEntry(
      baseEntry({ estimatedCostsUsd: 1.5 }),
      [c(t0 + 60, 106, 107, 94.5, 95)],
      (t0 + 300) * 1000,
    )
    const grossLoss = ((106 - 95) / 106) * 96.36
    expect(res.entry.savedBySkipUsd).toBeCloseTo(grossLoss + 1.5, 1)
    expect(res.entry.userOutcomeNote).toContain('est. after costs')
    expect(res.alert?.caption).toContain('estimated, after costs')
  })
})
