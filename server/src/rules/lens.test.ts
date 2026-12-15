import { describe, expect, it } from 'vitest'

import {
  activeTargetOf,
  canTradeNow,
  classifyLifecycle,
  evaluateSetupMath,
  type LensCandle,
  normalizeEntryBand,
  type SetupDraft,
  sizeForRisk,
} from './lens'

const baseDraft = (overrides: Partial<SetupDraft> = {}): SetupDraft => ({
  activeTargetIndex: 0,
  callerLeverage: null,
  entry: 100,
  parseConfidence: 'high',
  side: 'long',
  signalTimestampMs: 1_700_000_000_000,
  sourceTag: '@alpha_caller',
  stopLoss: 95,
  symbolOrMint: 'SOL',
  targets: [110],
  ...overrides,
})

const candle = (tsSec: number, open: number, high: number, low: number, close: number): LensCandle => [
  tsSec,
  open,
  high,
  low,
  close,
  1000,
]

describe('evaluateSetupMath', () => {
  it('computes 2.00x original R:R and 0.36x degraded R:R when SOL moves from $100 to $106', () => {
    const math = evaluateSetupMath(baseDraft(), 106)
    expect(math.validGeometry).toBe(true)
    expect(math.originalRR).toBeCloseTo(2.0, 5)
    // Reward left = 110 - 106 = 4; Risk now = 106 - 95 = 11 => 4 / 11 = 0.3636...
    expect(math.currentRR).toBeCloseTo(4 / 11, 4)
    expect(math.driftPct).toBeCloseTo(6, 5)
    expect(math.driftTone).toBe('amber')
  })

  it('handles short setups symmetrically for R:R and late drift', () => {
    const shortDraft = baseDraft({ entry: 100, side: 'short', stopLoss: 105, targets: [90] })
    const math = evaluateSetupMath(shortDraft, 94)
    expect(math.validGeometry).toBe(true)
    expect(math.originalRR).toBeCloseTo(2.0, 5)
    // Reward left = 94 - 90 = 4; Risk now = 105 - 94 = 11
    expect(math.currentRR).toBeCloseTo(4 / 11, 4)
    expect(math.driftPct).toBeCloseTo(6, 5)
    expect(math.driftTone).toBe('amber')
  })

  it('normalizes reversed entry zones and uses midpoint for original R:R', () => {
    expect(normalizeEntryBand([102, 98])).toEqual([98, 102])
    const math = evaluateSetupMath(baseDraft({ entry: [102, 98] }), 100)
    expect(math.entryRef).toBe(100)
    expect(math.originalRR).toBeCloseTo(2.0, 5)
  })

  it('supports multi-target selection via activeTargetIndex', () => {
    const d = baseDraft({ activeTargetIndex: 1, targets: [105, 115, 125] })
    expect(activeTargetOf(d)).toBe(115)
    const math = evaluateSetupMath(d, 100)
    expect(math.originalRR).toBeCloseTo(3.0, 5)
  })

  it('rejects missing stop-loss or inverted levels', () => {
    expect(evaluateSetupMath(baseDraft({ stopLoss: null }), 100).validGeometry).toBe(false)
    expect(evaluateSetupMath(baseDraft({ stopLoss: 101 }), 100).geometryError).toContain('below entry')
    expect(evaluateSetupMath(baseDraft({ side: 'short', stopLoss: 99, targets: [90] }), 100).geometryError).toContain(
      'above entry',
    )
  })

  it('supports CMP (null entry) setups without inventing original R:R', () => {
    const math = evaluateSetupMath(baseDraft({ entry: null }), 100)
    expect(math.validGeometry).toBe(true)
    expect(math.originalRR).toBeNull()
    expect(math.currentRR).toBeCloseTo(2.0, 5)
  })
})

describe('classifyLifecycle', () => {
  const t0 = 1_700_000_000

  it('marks setup valid_entry when price is within the entry zone', () => {
    const res = classifyLifecycle(baseDraft({ signalTimestampMs: t0 * 1000 }), 100.8, [], (t0 + 300) * 1000)
    expect(res.status).toBe('valid_entry')
    expect(res.canLimitAtOriginalEntry).toBe(false)
  })

  it('marks setup late_drifted and enables limit-at-entry when price ran toward TP', () => {
    const res = classifyLifecycle(baseDraft({ signalTimestampMs: t0 * 1000 }), 106, [], (t0 + 300) * 1000)
    expect(res.status).toBe('late_drifted')
    expect(res.canLimitAtOriginalEntry).toBe(true)
  })

  it('detects already_played_out when TP was hit earlier and price retraced back to entry', () => {
    const candles: LensCandle[] = [
      candle(t0 + 60, 100, 101, 99.8, 100.5), // touches entry $100
      candle(t0 + 120, 100.5, 111.2, 100.4, 108), // hits TP $110!
      candle(t0 + 180, 108, 108, 100.1, 100.4), // retraces back near $100
    ]
    const res = classifyLifecycle(baseDraft({ signalTimestampMs: t0 * 1000 }), 100.4, candles, (t0 + 240) * 1000)
    expect(res.status).toBe('already_played_out')
    expect(res.playedOutHit).toBe('tp')
  })

  it('detects already_played_out when live price is already below SL or above TP', () => {
    expect(classifyLifecycle(baseDraft(), 110.5, [], (t0 + 60) * 1000).playedOutHit).toBe('tp')
    expect(classifyLifecycle(baseDraft(), 94.8, [], (t0 + 60) * 1000).playedOutHit).toBe('sl')
  })

  it('marks waiting_for_entry when price has not yet reached entry trigger and disallows market trade-now', () => {
    const res = classifyLifecycle(baseDraft({ entry: 100, stopLoss: 92 }), 97, [], (t0 + 60) * 1000)
    expect(res.status).toBe('waiting_for_entry')
    expect(res.canLimitAtOriginalEntry).toBe(true)
    expect(canTradeNow('waiting_for_entry')).toBe(false)
    expect(canTradeNow('already_played_out')).toBe(false)
    expect(canTradeNow('incomplete')).toBe(false)
    expect(canTradeNow('valid_entry')).toBe(true)
    expect(canTradeNow('late_drifted')).toBe(true)
  })
})

describe('spot sizeForRisk table (0.2)', () => {
  it('sizes long spot setups from risk budget, stop distance, and roundtrip costs', () => {
    const plan = sizeForRisk({
      entryCostRate: 0.005,
      entryUsed: 100,
      exitCostRate: 0.005,
      riskBudgetUsd: 10,
      side: 'long',
      stopLoss: 90,
      target: 130,
      venue: 'spot',
    })
    expect(plan.ok).toBe(true)
    // 10% stop + 1% roundtrip costs = 11% => notional = 10 / 0.11 = $90.909...
    expect(plan.notionalUsd).toBeCloseTo(10 / 0.11, 2)
    expect(plan.expectedLossAtSlUsd).toBeCloseTo(10, 4)
  })

  it('rejects spot shorts, clamps tight stops to max notional, and caps to wallet balance / daily limit', () => {
    expect(
      sizeForRisk({
        entryUsed: 100,
        riskBudgetUsd: 10,
        side: 'short',
        stopLoss: 110,
        target: 80,
        venue: 'spot',
      }).ok,
    ).toBe(false)

    const tight = sizeForRisk({
      entryCostRate: 0.002,
      entryUsed: 100,
      exitCostRate: 0.002,
      maxNotionalCapUsd: 1000,
      riskBudgetUsd: 50,
      side: 'long',
      stopLoss: 99,
      target: 110,
      venue: 'spot',
    })
    expect(tight.ok).toBe(true)
    expect(tight.notionalUsd).toBe(1000)

    const capped = sizeForRisk({
      entryCostRate: 0.002,
      entryUsed: 100,
      exitCostRate: 0.002,
      riskBudgetUsd: 50,
      side: 'long',
      stopLoss: 90,
      target: 120,
      venue: 'spot',
      walletBalanceUsd: 120,
    })
    expect(capped.ok).toBe(true)
    expect(capped.notionalUsd).toBe(120)
    expect(capped.expectedLossAtSlUsd).toBeLessThan(50)
    expect(capped.leverageWarning).toContain('wallet balance')

    const dailyCapped = sizeForRisk({
      entryUsed: 100,
      remainingDailyLossUsd: 5,
      riskBudgetUsd: 25,
      side: 'long',
      stopLoss: 90,
      target: 120,
      venue: 'spot',
    })
    expect(dailyCapped.ok).toBe(true)
    expect(dailyCapped.cappedByDailyLimit).toBe(true)
    expect(dailyCapped.expectedLossAtSlUsd).toBeCloseTo(5, 4)
  })
})

describe('sizeForRisk', () => {
  it('sizes notional from risk budget including open+close fees so SL loss equals budget', () => {
    const plan = sizeForRisk({
      entryUsed: 100,
      mode: 'smart',
      riskBudgetUsd: 10,
      side: 'long',
      stopLoss: 95,
      takerFeeRate: 0.0005,
      target: 110,
      venue: 'perp',
      venueMaxLeverage: 20,
    })
    expect(plan.ok).toBe(true)
    // 5% stop + 0.1% roundtrip fee = 5.1% => 10 / 0.051 = $196.078...
    expect(plan.notionalUsd).toBeCloseTo(10 / 0.051, 2)
    expect(plan.expectedLossAtSlUsd).toBeCloseTo(10, 4)
  })

  it('catches caller 20x liquidation collision on a 5% stop and caps leverage safely', () => {
    // At 50% maintenance margin, 20x long from $100 liquidates at $97.50 — well ABOVE the $95 stop-loss!
    const plan = sizeForRisk({
      callerLeverage: 20,
      entryUsed: 100,
      maintenancePct: 50,
      mode: 'pro',
      riskBudgetUsd: 10,
      side: 'long',
      stopLoss: 95,
      takerFeeRate: 0.0005,
      target: 110,
      venue: 'perp',
      venueMaxLeverage: 20,
    })
    expect(plan.ok).toBe(true)
    expect(plan.safeLeverage).toBeLessThanOrEqual(9) // 9x liq = 94.44 (0.56% below $95 SL)
    expect(plan.liquidationUsd).toBeLessThan(95)
    expect(plan.leverageWarning).toContain('liquidate before')
  })

  it('respects Protect mode 3x cap and remaining daily loss limit', () => {
    const plan = sizeForRisk({
      callerLeverage: 10,
      entryUsed: 100,
      mode: 'protect',
      remainingDailyLossUsd: 6,
      riskBudgetUsd: 15,
      side: 'long',
      stopLoss: 95,
      takerFeeRate: 0.0005,
      target: 110,
      venue: 'perp',
    })
    expect(plan.ok).toBe(true)
    expect(plan.cappedByDailyLimit).toBe(true)
    expect(plan.effectiveRiskUsd).toBe(6)
    expect(plan.safeLeverage).toBe(3)
    expect(plan.leverageWarning).toContain('Protect mode caps leverage at 3x')
  })

  it('blocks sizing when daily loss limit is already exhausted or spot short is requested', () => {
    expect(
      sizeForRisk({
        entryUsed: 100,
        remainingDailyLossUsd: 0,
        riskBudgetUsd: 10,
        side: 'long',
        stopLoss: 95,
        takerFeeRate: 0.001,
        target: 110,
        venue: 'spot',
      }).ok,
    ).toBe(false)

    expect(
      sizeForRisk({
        entryUsed: 100,
        riskBudgetUsd: 10,
        side: 'short',
        stopLoss: 105,
        takerFeeRate: 0.001,
        target: 90,
        venue: 'spot',
      }).ok,
    ).toBe(false)
  })

  it('caps spot notional at $1,000 v1 limit', () => {
    const plan = sizeForRisk({
      entryUsed: 100,
      riskBudgetUsd: 50,
      side: 'long',
      stopLoss: 99, // 1% tight stop => raw ~$4,166 notional
      takerFeeRate: 0.001,
      target: 105,
      venue: 'spot',
    })
    expect(plan.ok).toBe(true)
    expect(plan.notionalUsd).toBe(1000)
    expect(plan.safeLeverage).toBe(1)
  })
})

describe('sizeForRisk net reward:risk', () => {
  const base = {
    entryUsed: 100,
    riskBudgetUsd: 10,
    side: 'long' as const,
    stopLoss: 95,
    takerFeeRate: 0.001,
    target: 110,
  }

  it('reports reward:risk after fees, lower than the 2.00x gross figure', () => {
    const plan = sizeForRisk({ ...base, venue: 'spot' })
    // gain (10% - 0.2%) over loss (5% + 0.2%), both on the same notional
    expect(plan.netRR).toBeCloseTo(0.098 / 0.052, 4)
    expect(plan.netRR!).toBeLessThan(2)
    expect(plan.entryCostUsd! + plan.exitCostUsd!).toBeCloseTo(plan.notionalUsd! * 0.002, 6)
    expect(plan.expectedGainAtTpUsd! / plan.expectedLossAtSlUsd!).toBeCloseTo(plan.netRR!, 6)
  })

  it('has no net R:R without a usable target, and none for a refused plan', () => {
    expect(sizeForRisk({ ...base, target: null, venue: 'spot' }).netRR).toBeNull()
    const refused = sizeForRisk({ ...base, stopLoss: null, venue: 'spot' })
    expect(refused.ok).toBe(false)
    expect(refused.netRR).toBeNull()
    expect(refused.entryCostUsd).toBeNull()
    expect(refused.exitCostUsd).toBeNull()
  })
})

describe('sizeForRisk with separate entry and exit costs', () => {
  const base = {
    entryUsed: 100,
    riskBudgetUsd: 10,
    side: 'long' as const,
    stopLoss: 95,
    target: 110,
    venue: 'spot' as const,
  }

  it('adds each cost once to the loss and subtracts it once from the gain', () => {
    const plan = sizeForRisk({ ...base, entryCostRate: 0.004, exitCostRate: 0.012 })
    // loss 5% + 0.4% + 1.2% = 6.6% of notional; gain 10% - 1.6% = 8.4%
    expect(plan.notionalUsd).toBeCloseTo(10 / 0.066, 4)
    expect(plan.expectedLossAtSlUsd).toBeCloseTo(10, 4)
    expect(plan.expectedGainAtTpUsd).toBeCloseTo(plan.notionalUsd! * 0.084, 4)
    expect(plan.entryCostUsd).toBeCloseTo(plan.notionalUsd! * 0.004, 6)
    expect(plan.exitCostUsd).toBeCloseTo(plan.notionalUsd! * 0.012, 6)
  })

  it('treats missing costs as zero, so the net figure equals the gross one', () => {
    const plan = sizeForRisk(base)
    expect(plan.netRR).toBeCloseTo(2, 6)
    expect(plan.entryCostUsd).toBe(0)
    expect(plan.exitCostUsd).toBe(0)
  })

  it('falls back to the venue fee for a side with no own rate', () => {
    const plan = sizeForRisk({ ...base, takerFeeRate: 0.001, exitCostRate: 0.01 })
    expect(plan.entryCostUsd).toBeCloseTo(plan.notionalUsd! * 0.001, 6)
    expect(plan.exitCostUsd).toBeCloseTo(plan.notionalUsd! * 0.01, 6)
  })
})
