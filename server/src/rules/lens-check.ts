import type {
  LensCheckItem,
  LensEntryWatch,
  LensEvaluateResponse,
  LensJournalEntry,
  LensPlanCheck,
  LensPlanGrade,
  LensPlanTarget,
  LensPlanV2,
  LensSide,
  PerpFundingEstimate,
} from '../api-types'

const PLAN_TTL_MS = 48 * 3_600_000
const STALE_DATA_MS = 5 * 60_000

function splitTargets(targets: readonly number[]): LensPlanTarget[] {
  if (targets.length === 0) return []
  const base = Math.floor(100 / targets.length)
  const rem = 100 - base * targets.length
  return targets.map((price, idx) => ({
    price,
    splitPct: base + (idx === 0 ? rem : 0),
  }))
}

/** L1: Builds the canonical Plan v2 object from a live evaluation. */
export function buildPlanV2(
  ev: Omit<LensEvaluateResponse, 'plan' | 'planCheck'>,
  riskBudgetUsd: number,
  nowMs = Date.now(),
): LensPlanV2 {
  const sizing = ev.lifecycle.status === 'late_drifted' && ev.limitSizing?.ok ? ev.limitSizing : ev.marketSizing
  const entryType: LensPlanV2['entryType'] =
    ev.draft.entry === null ? 'market' : Array.isArray(ev.draft.entry) ? 'band' : 'limit'
  return {
    entryBand: ev.math.entryBand,
    entryType,
    expiresAt: nowMs + PLAN_TTL_MS,
    instrument: ev.asset.symbol,
    leverage: sizing.safeLeverage,
    mint: ev.asset.mint,
    notionalUsd: sizing.notionalUsd,
    perpSymbol: ev.asset.perpSymbol,
    quantity: sizing.quantity,
    riskBudgetUsd,
    side: ev.draft.side,
    signalTimestampMs: ev.draft.signalTimestampMs,
    stopLoss: ev.draft.stopLoss,
    targets: splitTargets(ev.draft.targets),
    venue: ev.asset.activeVenue,
    version: 2,
  }
}

/** L1: Adapter converting a legacy v1 journal row to canonical Plan v2. */
export function upgradeV1JournalToPlanV2(entry: LensJournalEntry): LensPlanV2 {
  const d = entry.draft
  const entryBand: [number, number] | null =
    d.entry === null ? null : Array.isArray(d.entry) ? [d.entry[0], d.entry[1]] : [d.entry, d.entry]
  return {
    entryBand,
    entryType: d.entry === null ? 'market' : Array.isArray(d.entry) ? 'band' : 'limit',
    expiresAt: entry.createdAt + PLAN_TTL_MS,
    instrument: entry.symbol,
    leverage: d.callerLeverage,
    mint: entry.mint,
    notionalUsd: entry.notionalUsd,
    perpSymbol: entry.perpSymbol,
    quantity: entry.notionalUsd && entry.arrivalPriceUsd > 0 ? entry.notionalUsd / entry.arrivalPriceUsd : null,
    riskBudgetUsd: entry.riskBudgetUsd,
    side: d.side,
    signalTimestampMs: d.signalTimestampMs,
    stopLoss: d.stopLoss,
    targets: splitTargets(d.targets),
    venue: entry.venue,
    version: 2,
  }
}

/**
 * L2: Deterministic, rule-based Plan Check (Grade A–D).
 * AI never decides or sizes. Any `fail` blocks `Trade now`.
 */
export function runPlanCheck(input: {
  ev: Omit<LensEvaluateResponse, 'plan' | 'planCheck'>
  fundingEstimate?: PerpFundingEstimate | null
  nowMs?: number
}): LensPlanCheck {
  const { ev, fundingEstimate = null, nowMs = Date.now() } = input
  const sizing = ev.marketSizing
  const checks: LensCheckItem[] = []

  // 1. Geometry
  const hasStop = ev.draft.stopLoss !== null
  const geomPass = ev.math.validGeometry && hasStop
  checks.push({
    detail: !hasStop
      ? 'Add a stop-loss so downside risk is bounded.'
      : ev.math.validGeometry
        ? 'Entry, stop, and target sit in valid order.'
        : (ev.math.geometryError ?? 'Invalid price geometry.'),
    id: 'geometry',
    label: 'Level geometry',
    status: geomPass ? 'pass' : 'fail',
    valueText: geomPass ? 'Valid' : !hasStop ? 'No stop' : 'Invalid',
  })

  // 2. Net R:R after costs
  const netRR = sizing.netRR ?? ev.math.currentRR
  const rrStatus = netRR === null ? 'warn' : netRR >= 1.5 ? 'pass' : netRR >= 1.0 ? 'warn' : 'fail'
  checks.push({
    detail:
      netRR === null
        ? 'Add a target to compute reward-to-risk.'
        : netRR >= 1.5
          ? 'Reward comfortably covers risk after fees.'
          : netRR >= 1.0
            ? 'Marginal reward-to-risk after fees.'
            : 'Expected gain is smaller than risk after costs.',
    id: 'net_rr',
    label: 'Net R:R',
    status: rrStatus,
    valueText: netRR !== null ? `${netRR.toFixed(2)}×` : '—',
  })

  // 3. Drift since signal / entry
  const drift = ev.math.driftPct
  const absDrift = drift === null ? null : Math.abs(drift)
  const driftStatus =
    ev.lifecycle.status === 'already_played_out'
      ? 'fail'
      : absDrift === null
        ? 'pass'
        : absDrift <= 2
          ? 'pass'
          : absDrift <= 5
            ? 'warn'
            : 'fail'
  checks.push({
    detail:
      ev.lifecycle.status === 'already_played_out'
        ? 'Target or stop was already hit.'
        : absDrift === null
          ? 'Market entry at current live price.'
          : `Price moved ${drift! >= 0 ? '+' : ''}${drift!.toFixed(1)}% from caller entry.`,
    id: 'drift',
    label: 'Price drift',
    status: driftStatus,
    valueText: absDrift === null ? 'Live' : `${drift! >= 0 ? '+' : ''}${drift!.toFixed(1)}%`,
  })

  // 4. Liquidity vs size (spot)
  const liq = ev.onChain.liquidityUsd
  const notional = sizing.notionalUsd
  if (ev.asset.activeVenue === 'spot') {
    const sharePct = liq && liq > 0 && notional ? (notional / liq) * 100 : null
    const liqStatus =
      liq === null
        ? 'warn'
        : liq < 10_000 || (sharePct !== null && sharePct > 5)
          ? 'fail'
          : liq < 50_000
            ? 'warn'
            : 'pass'
    checks.push({
      detail:
        liq === null
          ? 'Pool liquidity unavailable.'
          : liq < 10_000
            ? 'Thin liquidity — high rug/impact risk.'
            : `Order is ${sharePct !== null ? `${sharePct.toFixed(2)}%` : 'small'} of pool reserve.`,
      id: 'liquidity_vs_size',
      label: 'Liquidity vs size',
      status: liqStatus,
      valueText: liq !== null ? (liq >= 1e6 ? `$${(liq / 1e6).toFixed(1)}M` : `$${Math.round(liq / 1000)}k`) : '—',
    })
  }

  // 5. Exit slippage
  const slip = ev.onChain.estimatedExitSlippagePct
  if (slip !== null) {
    checks.push({
      detail:
        slip > 5
          ? 'Estimated exit impact exceeds 5%.'
          : slip > 2
            ? 'Noticeable exit impact; consider smaller size.'
            : 'Exit slippage is reasonable for this size.',
      id: 'exit_slippage',
      label: 'Exit slippage',
      status: slip > 5 ? 'fail' : slip > 2 ? 'warn' : 'pass',
      valueText: `${slip.toFixed(2)}%`,
    })
  }

  // 6. Stop vs liquidation (perps)
  if (ev.asset.activeVenue === 'perp' && ev.draft.stopLoss !== null && sizing.liquidationUsd !== null) {
    const safeStop =
      ev.draft.side === 'long' ? ev.draft.stopLoss > sizing.liquidationUsd : ev.draft.stopLoss < sizing.liquidationUsd
    checks.push({
      detail: safeStop
        ? 'Stop-loss triggers before estimated liquidation.'
        : 'Estimated liquidation would hit before your stop-loss.',
      id: 'stop_vs_liq',
      label: 'Stop vs liquidation',
      status: safeStop ? 'pass' : 'fail',
      valueText: safeStop ? 'Protected' : 'At risk',
    })
  }

  // 7. Safety label
  const safety = ev.onChain.safetyLabel
  if (safety !== null) {
    checks.push({
      detail:
        ev.onChain.safetyReason ?? (safety === 'safe' ? 'Passed automated safety checks.' : `Token flagged ${safety}.`),
      id: 'safety_label',
      label: 'Token safety',
      status: safety === 'danger' ? 'fail' : safety === 'risky' || safety === 'unknown' ? 'warn' : 'pass',
      valueText: safety.toUpperCase(),
    })
  }

  // 8. Smart money
  const holders = ev.onChain.smartHolders
  checks.push({
    detail: ev.onChain.smartMoneyNote ?? 'No ranked smart wallets currently detected.',
    id: 'smart_money',
    label: 'Smart money',
    status: 'pass',
    valueText: holders && holders > 0 ? `${holders} in` : 'Neutral',
  })

  // 9. Funding (perps)
  if (ev.asset.activeVenue === 'perp' && fundingEstimate) {
    const highCost = fundingEstimate.direction === 'pay' && Math.abs(fundingEstimate.rate24hPct) > 0.5
    checks.push({
      detail:
        fundingEstimate.direction === 'receive'
          ? `Estimated 8h funding credit ≈ $${Math.abs(fundingEstimate.cost8hUsd).toFixed(2)}.`
          : `Estimated 8h holding cost ≈ $${Math.abs(fundingEstimate.cost8hUsd).toFixed(2)}.`,
      id: 'funding',
      label: 'Funding (8h est.)',
      status: highCost ? 'warn' : 'pass',
      valueText: `${fundingEstimate.cost8hUsd >= 0 ? '-' : '+'}$${Math.abs(fundingEstimate.cost8hUsd).toFixed(2)}`,
    })
  }

  // 10. Data freshness
  const updatedMs = Date.parse(ev.asset.updatedAt)
  const ageMs = Number.isFinite(updatedMs) ? Math.max(0, nowMs - updatedMs) : Number.POSITIVE_INFINITY
  const stale = ageMs > STALE_DATA_MS
  checks.push({
    detail: stale
      ? 'Price data is older than 5 minutes. Refresh before trading.'
      : 'Live quote within freshness window.',
    id: 'freshness',
    label: 'Data freshness',
    status: stale ? 'fail' : ageMs > 60_000 ? 'warn' : 'pass',
    valueText: stale ? 'Stale' : `${Math.round(ageMs / 1000)}s`,
  })

  const fails = checks.filter((c) => c.status === 'fail')
  const warns = checks.filter((c) => c.status === 'warn')
  let grade: LensPlanGrade
  if (fails.length === 0 && warns.length <= 1) grade = 'A'
  else if (fails.length === 0) grade = 'B'
  else if (
    fails.length === 1 &&
    !fails.some((f) => f.id === 'geometry' || f.id === 'safety_label' || f.id === 'stop_vs_liq')
  ) {
    grade = 'C'
  } else {
    grade = 'D'
  }

  return {
    blockReason: fails[0] ? `${fails[0].label}: ${fails[0].detail}` : null,
    checks,
    grade,
    tradeNowBlocked: fails.length > 0,
  }
}

/** L4: Evaluates a Watch-entry record on a price tick. Fires once inside band only if plan passes; expires cleanly. */
export function evaluateEntryWatch(
  watch: LensEntryWatch,
  priceUsd: number,
  planPasses: boolean,
  nowMs = Date.now(),
): { fire: boolean; expired: boolean } {
  if (!watch.active || watch.firedAt !== null) return { expired: false, fire: false }
  if (nowMs >= watch.expiresAt) return { expired: true, fire: false }
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) return { expired: false, fire: false }
  const inBand = priceUsd >= watch.entryLow && priceUsd <= watch.entryHigh
  return { expired: false, fire: inBand && planPasses }
}

/** L5: Fresh-quote approval gate comparing reviewed price against freshly evaluated numbers. */
export function compareApprovalSnapshot(
  reviewedPriceUsd: number,
  freshEvaluation: LensEvaluateResponse,
  maxDriftPct = 1.5,
): { ok: boolean; driftExceeded: boolean; changes: string[] } {
  const changes: string[] = []
  const freshPrice = freshEvaluation.asset.priceUsd
  let driftExceeded = false
  if (reviewedPriceUsd > 0 && freshPrice > 0) {
    const movePct = ((freshPrice - reviewedPriceUsd) / reviewedPriceUsd) * 100
    if (Math.abs(movePct) > maxDriftPct) {
      driftExceeded = true
      changes.push(`Price moved ${movePct >= 0 ? '+' : ''}${movePct.toFixed(2)}% since review.`)
    }
  }
  if (freshEvaluation.planCheck?.tradeNowBlocked) {
    changes.push(freshEvaluation.planCheck.blockReason ?? 'Plan Check failed on fresh quote.')
  }
  if (!freshEvaluation.marketSizing.ok) {
    changes.push(freshEvaluation.marketSizing.reason ?? 'Position can no longer be sized.')
  }
  return {
    changes,
    driftExceeded,
    ok: !driftExceeded && changes.length === 0,
  }
}

/** L8: Computes exact SL & TP prices in reverse from an existing holding/position and a chosen risk budget. */
export function computePositionPlan(input: {
  entryPriceUsd: number
  quantity: number
  side: LensSide
  riskBudgetUsd: number
  rrMultiple?: number
}): { ok: true; stopLoss: number; takeProfit: number; stopPct: number } | { ok: false; reason: string } {
  const { entryPriceUsd, quantity, riskBudgetUsd, rrMultiple = 2, side } = input
  if (!(entryPriceUsd > 0) || !(quantity > 0) || !(riskBudgetUsd > 0)) {
    return { ok: false, reason: 'Entry price, position quantity, and risk budget must be positive.' }
  }
  const notional = entryPriceUsd * quantity
  const stopFraction = riskBudgetUsd / notional
  if (stopFraction < 0.005) {
    return { ok: false, reason: 'Risk budget is too tiny (<0.5% move) for this position size.' }
  }
  if (stopFraction >= 0.85) {
    return { ok: false, reason: 'Risk budget exceeds 85% of the position value.' }
  }
  const stopDistance = entryPriceUsd * stopFraction
  const stopLoss = side === 'long' ? entryPriceUsd - stopDistance : entryPriceUsd + stopDistance
  const takeProfit =
    side === 'long' ? entryPriceUsd + stopDistance * rrMultiple : entryPriceUsd - stopDistance * rrMultiple
  if (!(stopLoss > 0) || !(takeProfit > 0)) {
    return { ok: false, reason: 'Computed stop or target fell below zero.' }
  }
  return {
    ok: true,
    stopLoss: Number(stopLoss.toPrecision(6)),
    stopPct: Number((stopFraction * 100).toFixed(2)),
    takeProfit: Number(takeProfit.toPrecision(6)),
  }
}
