import type { LensJournalEntry, LensScanState, LensShadowLeg, LensTrackStats } from '../api-types'
import { activeTargetOf, type LensCandle, normalizeEntryBand } from './lens'

export const LENS_EXPIRY_MS = 48 * 3_600_000

const MINUTE_SEC = 60
/**
 * A 1-minute candle is only read once it has been closed for this long. Providers publish a candle a little after its
 * minute ends, and the checkpoint moves past a minute for good, so reading too early could skip it forever.
 */
export const CANDLE_SETTLE_SEC = 120

export interface LensShadowResolution {
  changed: boolean
  entry: LensJournalEntry
  alert: { title: string; caption: string } | null
}

export interface LensScanMeta {
  /** False when the candle fetch stopped before reaching the checkpoint; the gap is recorded, not hidden. */
  complete?: boolean
}

/** Open time of the newest candle that counts as closed and published at `nowMs`. */
const lastSettledSec = (nowMs: number) =>
  Math.floor((nowMs / 1000 - MINUTE_SEC - CANDLE_SETTLE_SEC) / MINUTE_SEC) * MINUTE_SEC

/** The candle range still to read for an open entry: from just after its checkpoint to now (now includes the forming candle, for the live price only). */
export function lensScanRange(entry: LensJournalEntry, nowMs: number): { fromSec: number; toSec: number } {
  const startSec = Math.floor(entry.createdAt / 1000) - MINUTE_SEC
  const fromSec = entry.scan ? Math.max(startSec, entry.scan.checkpointSec + MINUTE_SEC) : startSec
  const endSec = Math.floor((entry.createdAt + LENS_EXPIRY_MS) / 1000)
  return { fromSec, toSec: Math.min(Math.floor(nowMs / 1000), endSec + MINUTE_SEC) }
}

function legPnl(side: 'long' | 'short', entryUsd: number, exitUsd: number, notionalUsd: number): number {
  if (!(entryUsd > 0) || !(notionalUsd > 0)) return 0
  const move = (side === 'long' ? exitUsd - entryUsd : entryUsd - exitUsd) / entryUsd
  return Number((move * notionalUsd).toFixed(2))
}

interface ScannedLeg {
  leg: LensShadowLeg
  /** Whether the entry zone has been touched (always true for the import-time plan). */
  active: boolean
}

/**
 * Continues one plan over candles it has not seen. A hit (TP or SL) is final and never rescanned. When both levels sit
 * inside one candle the order is unknown, so the stop-loss is assumed and the leg is flagged `ambiguous`.
 */
function scanLeg(args: {
  side: 'long' | 'short'
  entryBand: [number, number]
  active: boolean
  prev: LensShadowLeg
  tp: number | null
  sl: number | null
  notionalUsd: number
  fresh: LensCandle[]
  expired: boolean
  lastClose: number | null
}): ScannedLeg {
  const { entryBand, expired, fresh, lastClose, notionalUsd, prev, side, sl, tp } = args
  if (prev.state === 'tp' || prev.state === 'sl') return { active: true, leg: prev }

  const entryRef = (entryBand[0] + entryBand[1]) / 2
  const long = side === 'long'
  let active = args.active

  for (const [ts, , high, low] of fresh) {
    if (!active) {
      if (low <= entryBand[1] * 1.002 && high >= entryBand[0] * 0.998) active = true
      continue
    }
    const hitSl = sl !== null && (long ? low <= sl : high >= sl)
    const hitTp = tp !== null && (long ? high >= tp : low <= tp)
    if (hitSl) {
      return {
        active,
        leg: {
          atMs: ts * 1000,
          entryUsd: entryRef,
          exitUsd: sl,
          pnlUsd: legPnl(side, entryRef, sl, notionalUsd),
          state: 'sl',
          ...(hitTp ? { ambiguous: true } : {}),
        },
      }
    }
    if (hitTp) {
      return {
        active,
        leg: {
          atMs: ts * 1000,
          entryUsd: entryRef,
          exitUsd: tp,
          pnlUsd: legPnl(side, entryRef, tp, notionalUsd),
          state: 'tp',
        },
      }
    }
  }

  if (!expired) return { active, leg: { entryUsd: entryRef, exitUsd: null, pnlUsd: null, state: 'pending' } }
  if (!active) return { active, leg: { entryUsd: entryRef, exitUsd: null, pnlUsd: 0, state: 'not_triggered' } }
  return {
    active,
    leg: {
      entryUsd: entryRef,
      exitUsd: lastClose,
      pnlUsd: lastClose !== null ? legPnl(side, entryRef, lastClose, notionalUsd) : null,
      state: 'expired',
    },
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10
const round2 = (n: number) => Math.round(n * 100) / 100
const usd = (n: number) => `$${Math.abs(n).toFixed(2)}`
const signedUsd = (n: number) => `${n < 0 ? '−' : '+'}${usd(n)}`

/**
 * How far price moved for and against the trade since the user saw it, and what the sized position would have made or
 * lost. `candles` are only the ones not seen before: the moves are running maxima and survive between ticks. They stop
 * growing once the import-time plan has hit TP or SL (what happened after the verdict was known is not part of it).
 *
 * The P&L is gross (price change on the sized position). When costs were estimated at save time they are subtracted to
 * give an estimated net figure, and `pnlBasis` says which of the two a screen should lead with.
 */
export function trackLensEntry(
  current: LensJournalEntry,
  candles: LensCandle[],
  arrivalPlan: LensShadowLeg,
  arrivalNotionalUsd: number,
  lastPriceUsd: number | null,
  nowMs: number,
): LensTrackStats {
  const prev = current.track ?? null
  const base = current.arrivalPriceUsd
  const long = current.draft.side === 'long'
  const wasFinal = current.arrivalPlan.state === 'tp' || current.arrivalPlan.state === 'sl'
  const hit = arrivalPlan.state === 'tp' || arrivalPlan.state === 'sl'
  const cutoffMs = hit ? (arrivalPlan.atMs ?? 0) : Infinity

  let favorable = prev?.maxFavorablePct ?? 0
  let adverse = prev?.maxAdversePct ?? 0
  if (base > 0 && !wasFinal) {
    for (const [ts, , high, low] of candles) {
      if (ts * 1000 > cutoffMs) break
      favorable = Math.max(favorable, ((long ? high - base : base - low) / base) * 100)
      adverse = Math.max(adverse, ((long ? base - low : high - base) / base) * 100)
    }
  }

  const last = lastPriceUsd ?? prev?.lastPriceUsd ?? null
  const final = arrivalPlan.state !== 'pending'
  const gross =
    final && arrivalPlan.pnlUsd !== null
      ? arrivalPlan.pnlUsd
      : last !== null
        ? legPnl(current.draft.side, base, last, arrivalNotionalUsd)
        : null
  const costs = current.estimatedCostsUsd ?? null
  const net = gross !== null && costs !== null && costs > 0 ? round2(gross - costs) : null

  return {
    hypotheticalFinal: final,
    hypotheticalNetUsd: net,
    hypotheticalUsd: gross,
    lastPriceUsd: last,
    maxAdversePct: round1(Math.max(0, adverse)),
    maxFavorablePct: round1(Math.max(0, favorable)),
    pnlBasis: net !== null ? 'estimated_net' : 'gross',
    updatedAt: nowMs,
  }
}

/** The loss a skipped trade would have taken, on the same basis the screens show. Zero when it would not have lost. */
function lossAvoided(t: LensTrackStats): number {
  const v = t.hypotheticalNetUsd ?? t.hypotheticalUsd
  return v !== null && v < 0 ? Number(Math.abs(v).toFixed(2)) : 0
}

/** "You'd have made $3.80 after estimated costs (+$4.20 before costs)" or, with no costs known, "... before costs". */
function pnlPhrase(t: LensTrackStats): string | null {
  if (t.hypotheticalNetUsd !== null && t.hypotheticalUsd !== null) {
    return `${t.hypotheticalNetUsd < 0 ? 'lost' : 'made'} about ${usd(t.hypotheticalNetUsd)} after estimated costs (${signedUsd(t.hypotheticalUsd)} before costs)`
  }
  if (t.hypotheticalUsd !== null)
    return `${t.hypotheticalUsd < 0 ? 'lost' : 'made'} ${usd(t.hypotheticalUsd)} before costs`
  return null
}

/** Closing sentence for the notification: what taking the trade would have done, and how far price ran each way. */
function trackSentence(t: LensTrackStats): string {
  const move = `Best +${t.maxFavorablePct.toFixed(1)}%, worst −${t.maxAdversePct.toFixed(1)}%.`
  const p = pnlPhrase(t)
  return p ? `You'd have ${p}. ${move}` : move
}

const AMBIGUOUS_NOTE =
  'Both levels were touched within the same 1-minute candle, so the order is unknown; stop-loss is assumed.'

/**
 * Advances a tracked setup over the 1-minute candles it has not seen yet (`candles` may include older ones; they are
 * skipped past the checkpoint) and returns the updated entry, whether anything changed, and a notification if the
 * result is now known. Both the Caller's Paper Plan and the Import-Time Market Plan are evaluated.
 */
export function resolveLensEntry(
  current: LensJournalEntry,
  candles: LensCandle[],
  nowMs: number,
  meta: LensScanMeta = {},
): LensShadowResolution {
  if (current.resolvedAt !== null) {
    return { alert: null, changed: false, entry: current }
  }

  const tp = activeTargetOf(current.draft)
  const sl = current.draft.stopLoss
  const expired = nowMs - current.createdAt >= LENS_EXPIRY_MS
  const windowEndMs = current.createdAt + LENS_EXPIRY_MS
  const ordered = [...candles]
    .filter(([ts]) => ts * 1000 >= current.createdAt - 60_000 && ts * 1000 <= Math.min(nowMs + 60_000, windowEndMs))
    .sort((a, b) => a[0] - b[0])

  const previousCheckpoint = current.scan?.checkpointSec ?? null
  const settledSec = lastSettledSec(nowMs)
  const fresh = ordered.filter((c) => c[0] <= settledSec && (previousCheckpoint === null || c[0] > previousCheckpoint))
  const lastSeen = ordered.at(-1)?.[4] ?? current.track?.lastPriceUsd ?? null

  const arrivalEntry = current.arrivalPriceUsd
  const arrivalStopPct =
    sl !== null && arrivalEntry > 0 ? Math.max(0.005, Math.abs(arrivalEntry - sl) / arrivalEntry) : 0.05
  const arrivalNotional = current.notionalUsd ?? current.riskBudgetUsd / arrivalStopPct

  const arrival = scanLeg({
    active: true,
    entryBand: [arrivalEntry, arrivalEntry],
    expired,
    fresh,
    lastClose: lastSeen,
    notionalUsd: arrivalNotional,
    prev: current.arrivalPlan,
    side: current.draft.side,
    sl,
    tp,
  })
  const arrivalPlan = arrival.leg

  const callerBand = normalizeEntryBand(current.draft.entry) ?? [arrivalEntry, arrivalEntry]
  const callerRef = (callerBand[0] + callerBand[1]) / 2
  const callerStopPct = sl !== null && callerRef > 0 ? Math.max(0.005, Math.abs(callerRef - sl) / callerRef) : 0.05
  const callerNotional = current.riskBudgetUsd / callerStopPct

  const caller = scanLeg({
    active: current.scan?.callerActive ?? (current.wasLateAtImport || current.draft.entry === null),
    entryBand: callerBand,
    expired,
    fresh,
    lastClose: lastSeen,
    notionalUsd: callerNotional,
    prev: current.callerPlan,
    side: current.draft.side,
    sl,
    tp,
  })
  const callerPlan = caller.leg

  const track = trackLensEntry(current, fresh, arrivalPlan, arrivalNotional, lastSeen, nowMs)

  // The checkpoint moves to the last settled minute only when the fetch really covered the range. Minutes with no
  // trades return no candle, so an empty but complete result is normal and still advances it. A fetch that failed
  // outright (incomplete and empty) leaves the checkpoint alone and is simply retried next tick. An incomplete fetch
  // that did return candles moves the checkpoint to the newest one and records that the older part was never read.
  const complete = meta.complete !== false
  const newestChecked = fresh.at(-1)?.[0] ?? null
  const baseline = previousCheckpoint ?? Math.floor(current.createdAt / 1000) - MINUTE_SEC - MINUTE_SEC
  const gap = !complete && newestChecked !== null
  const checkpointSec = complete ? Math.max(baseline, settledSec) : Math.max(baseline, newestChecked ?? baseline)
  const scan: LensScanState = {
    callerActive: caller.active,
    checkpointSec,
    partial: (current.scan?.partial ?? false) || gap,
  }

  const bothDone = arrivalPlan.state !== 'pending' && callerPlan.state !== 'pending'
  const resolvedAt = bothDone ? nowMs : null

  let savedBySkipUsd = current.savedBySkipUsd
  let userOutcomeNote = current.userOutcomeNote
  let alert: { title: string; caption: string } | null = null

  if (current.decision === 'skipped' && arrivalPlan.state !== 'pending') {
    if (arrivalPlan.state === 'sl' && arrivalPlan.ambiguous) {
      // Stop-loss is only assumed, so a saving cannot be claimed.
      savedBySkipUsd = 0
      userOutcomeNote = `Skipped · ${AMBIGUOUS_NOTE} No saving is claimed.`
      if (!current.notified) {
        alert = {
          caption: `${AMBIGUOUS_NOTE} Pulse can't say whether skipping saved you anything. ${trackSentence(track)}`,
          title: `${current.symbol} setup: result unclear`,
        }
      }
    } else if (arrivalPlan.state === 'sl') {
      savedBySkipUsd = lossAvoided(track)
      userOutcomeNote = `Good skip · late $${arrivalEntry.toFixed(2)} entry hit SL (saved $${savedBySkipUsd.toFixed(2)}${
        track.pnlBasis === 'estimated_net' ? ' est. after costs' : ' before costs'
      })`
      if (!current.notified) {
        alert = {
          caption: `Stop-loss hit first. Skipping saved you about ${usd(savedBySkipUsd)}${
            track.pnlBasis === 'estimated_net' ? ' (estimated, after costs)' : ' (before costs)'
          }. ${trackSentence(track)}`,
          title: `Good skip on ${current.symbol}`,
        }
      }
    } else if (arrivalPlan.state === 'tp') {
      savedBySkipUsd = 0
      userOutcomeNote = `Skipped · setup reached $${(tp ?? 0).toFixed(2)} target without you`
      if (!current.notified) {
        alert = {
          caption: `Target hit first. ${trackSentence(track)}`,
          title: `${current.symbol} setup hit target`,
        }
      }
    } else if (arrivalPlan.state === 'expired') {
      savedBySkipUsd = lossAvoided(track)
      userOutcomeNote = 'Skipped · 48h window expired without hitting TP or SL'
      if (!current.notified) {
        alert = {
          caption: `Neither target nor stop-loss was hit in 48h. ${trackSentence(track)}`,
          title: `${current.symbol} setup closed with no hit`,
        }
      }
    }
  } else if (current.decision === 'limit' && callerPlan.state !== 'pending') {
    userOutcomeNote =
      callerPlan.state === 'not_triggered'
        ? 'Resting limit at original entry never filled in 48h ($0 loss)'
        : callerPlan.state === 'tp'
          ? 'Limit entry triggered and reached target'
          : callerPlan.state === 'sl'
            ? `Limit entry triggered and hit stop-loss${callerPlan.ambiguous ? ` (${AMBIGUOUS_NOTE})` : ''}`
            : 'Limit window expired'
  } else if ((current.decision === 'practice' || current.decision === 'executed') && arrivalPlan.state !== 'pending') {
    userOutcomeNote =
      arrivalPlan.state === 'tp'
        ? 'Import-time plan reached take-profit'
        : arrivalPlan.state === 'sl'
          ? `Import-time plan hit stop-loss${arrivalPlan.ambiguous ? ` (${AMBIGUOUS_NOTE})` : ''}`
          : '48h Shadow tracking window completed'
  }

  const next: LensJournalEntry = {
    ...current,
    arrivalPlan,
    callerPlan,
    notified: current.notified || alert !== null,
    resolvedAt,
    savedBySkipUsd,
    scan,
    track,
    userOutcomeNote,
  }

  const before = current.track ?? null
  const trackChanged =
    before === null ||
    before.hypotheticalFinal !== track.hypotheticalFinal ||
    before.pnlBasis !== track.pnlBasis ||
    before.maxAdversePct !== track.maxAdversePct ||
    before.maxFavorablePct !== track.maxFavorablePct ||
    Math.abs((before.hypotheticalUsd ?? 0) - (track.hypotheticalUsd ?? 0)) >= 0.01
  const scanChanged =
    current.scan === undefined ||
    current.scan === null ||
    current.scan.checkpointSec !== scan.checkpointSec ||
    current.scan.callerActive !== scan.callerActive ||
    current.scan.partial !== scan.partial

  const changed =
    trackChanged ||
    scanChanged ||
    next.resolvedAt !== current.resolvedAt ||
    next.arrivalPlan.state !== current.arrivalPlan.state ||
    next.callerPlan.state !== current.callerPlan.state ||
    next.savedBySkipUsd !== current.savedBySkipUsd

  return { alert, changed, entry: next }
}
