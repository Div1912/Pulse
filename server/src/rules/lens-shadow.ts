import type { LensJournalEntry, LensShadowLeg } from '../api-types'
import { activeTargetOf, type LensCandle, normalizeEntryBand } from './lens'

export const LENS_EXPIRY_MS = 48 * 3_600_000

export interface LensShadowResolution {
  changed: boolean
  entry: LensJournalEntry
  alert: { title: string; caption: string } | null
}

function legPnl(side: 'long' | 'short', entryUsd: number, exitUsd: number, notionalUsd: number): number {
  if (!(entryUsd > 0) || !(notionalUsd > 0)) return 0
  const move = (side === 'long' ? exitUsd - entryUsd : entryUsd - exitUsd) / entryUsd
  return Number((move * notionalUsd).toFixed(2))
}

function resolveLegFromCandles(args: {
  side: 'long' | 'short'
  entryBand: [number, number]
  entryAlreadyActive: boolean
  tp: number | null
  sl: number | null
  notionalUsd: number
  candles: LensCandle[]
  expired: boolean
}): LensShadowLeg {
  const { candles, entryAlreadyActive, entryBand, expired, notionalUsd, side, sl, tp } = args
  const entryRef = (entryBand[0] + entryBand[1]) / 2
  const long = side === 'long'

  let active = entryAlreadyActive
  for (const [, , high, low] of candles) {
    if (!active) {
      if (low <= entryBand[1] * 1.002 && high >= entryBand[0] * 0.998) {
        active = true
      }
      continue
    }
    const hitSl = sl !== null && (long ? low <= sl : high >= sl)
    const hitTp = tp !== null && (long ? high >= tp : low <= tp)
    // Conservative rule: if one candle spans both TP and SL, SL wins.
    if (hitSl) {
      return {
        entryUsd: entryRef,
        exitUsd: sl,
        pnlUsd: legPnl(side, entryRef, sl, notionalUsd),
        state: 'sl',
      }
    }
    if (hitTp) {
      return {
        entryUsd: entryRef,
        exitUsd: tp,
        pnlUsd: legPnl(side, entryRef, tp, notionalUsd),
        state: 'tp',
      }
    }
  }

  if (!expired) {
    return { entryUsd: entryRef, exitUsd: null, pnlUsd: null, state: 'pending' }
  }
  if (!active) {
    return { entryUsd: entryRef, exitUsd: null, pnlUsd: 0, state: 'not_triggered' }
  }
  const lastClose = candles.at(-1)?.[4] ?? null
  return {
    entryUsd: entryRef,
    exitUsd: lastClose,
    pnlUsd: lastClose !== null ? legPnl(side, entryRef, lastClose, notionalUsd) : null,
    state: 'expired',
  }
}

/**
 * Evaluates both the Caller's Paper Plan and the Import-Time Market Plan against 1m/5m candles, and computes honest
 * "Saved by Skip" outcomes when a skipped setup hits stop-loss.
 */
export function resolveLensEntry(
  current: LensJournalEntry,
  candles: LensCandle[],
  nowMs: number,
): LensShadowResolution {
  if (current.resolvedAt !== null) {
    return { alert: null, changed: false, entry: current }
  }

  const tp = activeTargetOf(current.draft)
  const sl = current.draft.stopLoss
  const expired = nowMs - current.createdAt >= LENS_EXPIRY_MS
  const ordered = [...candles]
    .filter(([ts]) => ts * 1000 >= current.createdAt - 60_000 && ts * 1000 <= nowMs + 60_000)
    .sort((a, b) => a[0] - b[0])

  const arrivalEntry = current.arrivalPriceUsd
  const arrivalStopPct =
    sl !== null && arrivalEntry > 0 ? Math.max(0.005, Math.abs(arrivalEntry - sl) / arrivalEntry) : 0.05
  const arrivalNotional = current.notionalUsd ?? current.riskBudgetUsd / arrivalStopPct

  const arrivalPlan = resolveLegFromCandles({
    candles: ordered,
    entryAlreadyActive: true,
    entryBand: [arrivalEntry, arrivalEntry],
    expired,
    notionalUsd: arrivalNotional,
    side: current.draft.side,
    sl,
    tp,
  })

  const callerBand = normalizeEntryBand(current.draft.entry) ?? [arrivalEntry, arrivalEntry]
  const callerRef = (callerBand[0] + callerBand[1]) / 2
  const callerStopPct = sl !== null && callerRef > 0 ? Math.max(0.005, Math.abs(callerRef - sl) / callerRef) : 0.05
  const callerNotional = current.riskBudgetUsd / callerStopPct

  const callerPlan = resolveLegFromCandles({
    candles: ordered,
    entryAlreadyActive: current.wasLateAtImport || current.draft.entry === null,
    entryBand: callerBand,
    expired,
    notionalUsd: callerNotional,
    side: current.draft.side,
    sl,
    tp,
  })

  const bothDone = arrivalPlan.state !== 'pending' && callerPlan.state !== 'pending'
  const resolvedAt = bothDone ? nowMs : null

  let savedBySkipUsd = current.savedBySkipUsd
  let userOutcomeNote = current.userOutcomeNote
  let alert: { title: string; caption: string } | null = null

  if (current.decision === 'skipped' && arrivalPlan.state !== 'pending') {
    if (arrivalPlan.state === 'sl') {
      const saved = Math.max(0, Math.abs(arrivalPlan.pnlUsd ?? current.riskBudgetUsd))
      savedBySkipUsd = Number(saved.toFixed(2))
      userOutcomeNote = `Good skip · late $${arrivalEntry.toFixed(2)} entry hit SL (saved $${savedBySkipUsd.toFixed(2)})`
      if (!current.notified) {
        alert = {
          caption: `That $${arrivalEntry.toFixed(2)} ${current.symbol} setup hit stop-loss — skipping saved ~$${savedBySkipUsd.toFixed(2)}.`,
          title: `Good skip on ${current.symbol}`,
        }
      }
    } else if (arrivalPlan.state === 'tp') {
      savedBySkipUsd = 0
      userOutcomeNote = `Skipped · setup reached $${(tp ?? 0).toFixed(2)} target without you`
      if (!current.notified) {
        alert = {
          caption: `The ${current.symbol} setup you skipped reached its target. Review 3-way Shadow stats in Lens.`,
          title: `${current.symbol} setup hit target`,
        }
      }
    } else if (arrivalPlan.state === 'expired') {
      savedBySkipUsd = arrivalPlan.pnlUsd !== null && arrivalPlan.pnlUsd < 0 ? Math.abs(arrivalPlan.pnlUsd) : 0
      userOutcomeNote = 'Skipped · 48h window expired without hitting TP or SL'
    }
  } else if (current.decision === 'limit' && callerPlan.state !== 'pending') {
    userOutcomeNote =
      callerPlan.state === 'not_triggered'
        ? 'Resting limit at original entry never filled in 48h ($0 loss)'
        : callerPlan.state === 'tp'
          ? 'Limit entry triggered and reached target'
          : callerPlan.state === 'sl'
            ? 'Limit entry triggered and hit stop-loss'
            : 'Limit window expired'
  } else if ((current.decision === 'practice' || current.decision === 'executed') && arrivalPlan.state !== 'pending') {
    userOutcomeNote =
      arrivalPlan.state === 'tp'
        ? 'Import-time plan reached take-profit'
        : arrivalPlan.state === 'sl'
          ? 'Import-time plan hit stop-loss'
          : '48h Shadow tracking window completed'
  }

  const next: LensJournalEntry = {
    ...current,
    arrivalPlan,
    callerPlan,
    notified: current.notified || alert !== null,
    resolvedAt,
    savedBySkipUsd,
    userOutcomeNote,
  }

  const changed =
    next.resolvedAt !== current.resolvedAt ||
    next.arrivalPlan.state !== current.arrivalPlan.state ||
    next.callerPlan.state !== current.callerPlan.state ||
    next.savedBySkipUsd !== current.savedBySkipUsd

  return { alert, changed, entry: next }
}
