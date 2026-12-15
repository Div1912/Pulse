import { describe, expect, it } from 'vitest'

import type { LensEntryWatch, LensEvaluateResponse, LensJournalEntry } from '../api-types'
import {
  buildPlanV2,
  compareApprovalSnapshot,
  computePositionPlan,
  evaluateEntryWatch,
  runPlanCheck,
  upgradeV1JournalToPlanV2,
} from './lens-check'

function baseEval(over?: Partial<LensEvaluateResponse>): LensEvaluateResponse {
  const nowIso = new Date(1_700_000_000_000).toISOString()
  return {
    asset: {
      activeVenue: 'spot',
      availableVenues: ['spot'],
      imageUrl: null,
      mint: 'So11111111111111111111111111111111111111112',
      name: 'Solana',
      perpSymbol: null,
      priceUsd: 100,
      symbol: 'SOL',
      updatedAt: nowIso,
    },
    draft: {
      activeTargetIndex: 0,
      callerLeverage: null,
      entry: 100,
      parseConfidence: 'high',
      side: 'long',
      signalTimestampMs: 1_700_000_000_000 - 60_000,
      sourceTag: '@alice',
      stopLoss: 95,
      symbolOrMint: 'SOL',
      targets: [115, 125],
    },
    lifecycle: {
      canLimitAtOriginalEntry: false,
      headline: 'In entry zone',
      playedOutAtMs: null,
      playedOutHit: null,
      reason: 'Price is near entry.',
      status: 'valid_entry',
    },
    limitSizing: null,
    marketSizing: {
      cappedByDailyLimit: false,
      costSource: 'jupiter_quote',
      costsNote: null,
      effectiveRiskUsd: 10,
      entryCostKind: 'known',
      entryCostUsd: 0.2,
      exitCostUsd: 0.2,
      expectedGainAtTpUsd: 29,
      expectedLossAtSlUsd: 10,
      leverageWarning: null,
      liquidationUsd: null,
      marginUsd: null,
      netRR: 2.9,
      notionalUsd: 200,
      ok: true,
      quantity: 2,
      reason: null,
      safeLeverage: null,
    },
    math: {
      activeTarget: 115,
      currentRR: 3,
      driftPct: 0.2,
      driftTone: 'green',
      entryBand: [99.5, 100.5],
      entryRef: 100,
      geometryError: null,
      originalRR: 3,
      validGeometry: true,
    },
    onChain: {
      estimatedExitSlippagePct: 0.3,
      liquidityUsd: 2_500_000,
      safetyLabel: 'safe',
      safetyReason: null,
      smartHolders: 3,
      smartMoneyNote: '3 ranked smart wallets hold SOL',
    },
    ...over,
  }
}

describe('Lens Plan v2 + Plan Check + Watch + Approve + Position Sizing (L1, L2, L4, L5, L8)', () => {
  const NOW = 1_700_000_000_000

  it('L1: builds Plan v2 with target splits summing to 100% and upgrades v1 journal rows cleanly', () => {
    const ev = baseEval()
    const plan = buildPlanV2(ev, 10, NOW)
    expect(plan.version).toBe(2)
    expect(plan.targets).toEqual([
      { price: 115, splitPct: 50 },
      { price: 125, splitPct: 50 },
    ])
    const legacyRow = {
      arrivalPlan: { entryUsd: 100, exitUsd: null, pnlUsd: null, state: 'pending' },
      arrivalPriceUsd: 100,
      arrivalRR: 3,
      callerPlan: { entryUsd: 100, exitUsd: null, pnlUsd: null, state: 'pending' },
      createdAt: NOW,
      decision: 'legacy',
      draft: ev.draft,
      estimatedCostsUsd: 0.4,
      id: 'j1',
      mint: ev.asset.mint,
      notified: false,
      notionalUsd: 200,
      originalRR: 3,
      perpSymbol: null,
      practiceId: null,
      resolvedAt: null,
      riskBudgetUsd: 10,
      savedBySkipUsd: null,
      symbol: 'SOL',
      txSignature: null,
      userOutcomeNote: null,
      venue: 'spot',
      wasLateAtImport: false,
    } satisfies LensJournalEntry
    const upgraded = upgradeV1JournalToPlanV2(legacyRow)
    expect(upgraded.instrument).toBe('SOL')
    expect(upgraded.quantity).toBe(2)
  })

  it('L2: grades clean setup A and blocks Trade now when any check fails (danger token or stale data)', () => {
    const clean = runPlanCheck({ ev: baseEval(), nowMs: NOW })
    expect(clean.grade).toBe('A')
    expect(clean.tradeNowBlocked).toBe(false)

    const danger = runPlanCheck({
      ev: baseEval({ onChain: { ...baseEval().onChain, safetyLabel: 'danger', safetyReason: 'Honeypot' } }),
      nowMs: NOW,
    })
    expect(danger.grade).toBe('D')
    expect(danger.tradeNowBlocked).toBe(true)

    const stale = runPlanCheck({
      ev: baseEval({ asset: { ...baseEval().asset, updatedAt: new Date(NOW - 10 * 60_000).toISOString() } }),
      nowMs: NOW,
    })
    expect(stale.tradeNowBlocked).toBe(true)
    expect(stale.checks.find((c) => c.id === 'freshness')?.status).toBe('fail')
  })

  it('L4: watch-entry fires once when price enters band and plan passes, ignores failing plan, and expires', () => {
    const watch: LensEntryWatch = {
      active: true,
      createdAt: NOW - 60_000,
      draft: baseEval().draft,
      entryHigh: 101,
      entryLow: 99,
      expiresAt: NOW + 60_000,
      firedAt: null,
      id: 'w1',
      mint: 'm1',
      perpSymbol: null,
      riskBudgetUsd: 10,
      side: 'long',
      symbol: 'SOL',
      user: 'u1',
    }
    expect(evaluateEntryWatch(watch, 105, true, NOW)).toEqual({ expired: false, fire: false })
    expect(evaluateEntryWatch(watch, 100, false, NOW)).toEqual({ expired: false, fire: false })
    expect(evaluateEntryWatch(watch, 100, true, NOW)).toEqual({ expired: false, fire: true })
    expect(evaluateEntryWatch(watch, 100, true, NOW + 120_000)).toEqual({ expired: true, fire: false })
  })

  it('L5: fresh-quote approval blocks when drift exceeds limit', () => {
    const fresh = baseEval({ asset: { ...baseEval().asset, priceUsd: 103 } })
    fresh.planCheck = runPlanCheck({ ev: fresh, nowMs: NOW })
    const res = compareApprovalSnapshot(100, fresh, 1.5)
    expect(res.ok).toBe(false)
    expect(res.driftExceeded).toBe(true)
    expect(res.changes[0]).toContain('Price moved')
  })

  it('L8: computes exact SL/TP in reverse from held position size and risk budget', () => {
    const res = computePositionPlan({ entryPriceUsd: 100, quantity: 5, riskBudgetUsd: 25, rrMultiple: 2, side: 'long' })
    expect(res).toEqual({ ok: true, stopLoss: 95, stopPct: 5, takeProfit: 110 })

    const shortRes = computePositionPlan({
      entryPriceUsd: 100,
      quantity: 5,
      riskBudgetUsd: 25,
      rrMultiple: 2,
      side: 'short',
    })
    expect(shortRes).toEqual({ ok: true, stopLoss: 105, stopPct: 5, takeProfit: 90 })
  })
})
