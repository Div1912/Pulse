import type { LensJournalEntry, LensSide, WeeklyDisciplineReport } from '../api-types'

const WEEK_MS = 7 * 86_400_000

/**
 * J1: Computes R-multiple from actual fills (entry, stop-loss, exit) or realized P&L ÷ risk budget.
 * Positive R means profit in units of planned risk; -1.0R means stopped out at planned loss.
 */
export function computeRMultiple(input: {
  side: LensSide
  entryUsd: number | null
  stopLossUsd: number | null
  exitUsd: number | null
  pnlUsd?: number | null
  riskBudgetUsd?: number | null
}): number | null {
  const { entryUsd, exitUsd, pnlUsd = null, riskBudgetUsd = null, side, stopLossUsd } = input
  if (entryUsd !== null && exitUsd !== null && stopLossUsd !== null && entryUsd > 0 && exitUsd > 0 && stopLossUsd > 0) {
    const riskDist = side === 'long' ? entryUsd - stopLossUsd : stopLossUsd - entryUsd
    if (riskDist > 0) {
      const move = side === 'long' ? exitUsd - entryUsd : entryUsd - exitUsd
      return Math.round((move / riskDist) * 100) / 100
    }
  }
  if (pnlUsd !== null && riskBudgetUsd !== null && riskBudgetUsd > 0) {
    return Math.round((pnlUsd / riskBudgetUsd) * 100) / 100
  }
  return null
}

/** J1: Enriches a journal row with reconciled $ P&L and R-multiple from actual fills or settled leg. */
export function enrichJournalOutcome(entry: LensJournalEntry): LensJournalEntry {
  const entryUsd = entry.actualEntryUsd ?? entry.arrivalPlan.entryUsd ?? entry.arrivalPriceUsd
  const exitUsd = entry.actualExitUsd ?? entry.arrivalPlan.exitUsd
  const pnlUsd = entry.reconciledPnlUsd ?? entry.arrivalPlan.pnlUsd
  const reconciledR =
    entry.reconciledR ??
    computeRMultiple({
      entryUsd,
      exitUsd,
      pnlUsd,
      riskBudgetUsd: entry.riskBudgetUsd,
      side: entry.draft.side,
      stopLossUsd: entry.draft.stopLoss,
    })
  return {
    ...entry,
    reconciledPnlUsd: pnlUsd,
    reconciledR,
  }
}

/** J3: Builds the 7-day discipline report (followed vs skipped, saved-by-skip $, avg R, discipline score). */
export function buildWeeklyDisciplineReport(
  entries: readonly LensJournalEntry[],
  nowMs = Date.now(),
  optOut = false,
): WeeklyDisciplineReport {
  const cutoff = nowMs - WEEK_MS
  const recent = entries.filter((e) => e.createdAt >= cutoff).map(enrichJournalOutcome)
  const followed = recent.filter(
    (e) => e.decision === 'confirmed' || e.decision === 'executed' || e.decision === 'limit',
  )
  const skipped = recent.filter((e) => e.decision === 'skipped')
  const practice = recent.filter((e) => e.decision === 'practice')
  const savedBySkipUsd = Number(
    skipped.reduce((sum, e) => sum + (e.savedBySkipUsd && e.savedBySkipUsd > 0 ? e.savedBySkipUsd : 0), 0).toFixed(2),
  )
  const rValues = recent
    .filter((e) => e.decision !== 'skipped' && e.reconciledR !== null && e.reconciledR !== undefined)
    .map((e) => e.reconciledR!)
  const avgR = rValues.length > 0 ? Math.round((rValues.reduce((a, b) => a + b, 0) / rValues.length) * 100) / 100 : null

  const lateFollowed = followed.filter((e) => e.wasLateAtImport).length
  const withStop = recent.filter((e) => e.draft.stopLoss !== null).length
  const stopRatio = recent.length > 0 ? withStop / recent.length : 1
  const chasePenalty = followed.length > 0 ? (lateFollowed / followed.length) * 30 : 0
  const skipBonus = savedBySkipUsd > 0 ? Math.min(15, savedBySkipUsd / 5) : 0
  const disciplineScore = Math.max(0, Math.min(100, Math.round(stopRatio * 85 - chasePenalty + skipBonus)))

  return {
    avgR,
    disciplineScore,
    followedCount: followed.length,
    optOut,
    practiceCount: practice.length,
    savedBySkipUsd,
    skippedCount: skipped.length,
    totalSetups: recent.length,
    weekStartIso: new Date(cutoff).toISOString(),
  }
}
