import type { WatchDurationMin, WatchSnapshot, WatchTarget, WatchUrgency } from '../api-types'

export const WATCH_DURATIONS_MIN: WatchDurationMin[] = [15, 60, 240]
export const MAX_ACTIVE_WATCHES = 5
export const WATCH_PERIODIC_PUSH_MS = 180_000
export const WATCH_PRICE_DELTA_PCT = 1.0
export const NEAR_SL_PCT = 2.0
export const NEAR_TP_PCT = 2.0
export const NEAR_LIQ_PCT = 5.0

export function isValidWatchDuration(min: unknown): min is WatchDurationMin {
  return min === 15 || min === 60 || min === 240
}

export function formatRemaining(expiresAt: number, nowMs: number): string {
  const leftMs = Math.max(0, expiresAt - nowMs)
  if (leftMs <= 0) return 'Ended'
  const totalMin = Math.ceil(leftMs / 60_000)
  if (totalMin < 60) return `${totalMin}m left`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m === 0 ? `${h}h left` : `${h}h ${m}m left`
}

function fmtPrice(p: number | null): string {
  if (p === null || !Number.isFinite(p) || p <= 0) return '—'
  if (p >= 100) return `$${p.toFixed(2)}`
  if (p >= 1) return `$${p.toFixed(3)}`
  return `$${p.toPrecision(4)}`
}

function fmtSignedUsd(n: number | null): string | null {
  if (n === null || !Number.isFinite(n)) return null
  const abs = Math.abs(n)
  const text = abs >= 100 ? `$${abs.toFixed(0)}` : `$${abs.toFixed(2)}`
  return `${n >= 0 ? '+' : '−'}${text}`
}

/**
 * Signed distance in percent from `mark` to a threshold level in the favourable/adverse direction:
 * - For SL/Liquidation: positive % means how much cushion remains before hitting SL/Liq; <= 0 means crossed.
 * - For TP: positive % means how far left until TP is reached; <= 0 means reached.
 */
export function distancePctToLevel(
  side: WatchTarget['side'],
  mark: number | null,
  level: number | null,
  kind: 'sl' | 'tp' | 'liq',
): number | null {
  if (mark === null || level === null || !(mark > 0) || !(level > 0)) return null
  const isShort = side === 'short'
  if (kind === 'tp') {
    return isShort ? ((mark - level) / mark) * 100 : ((level - mark) / mark) * 100
  }
  return isShort ? ((level - mark) / mark) * 100 : ((mark - level) / mark) * 100
}

function kindPrefix(target: WatchTarget): string {
  if (target.kind === 'practice_perp') return `Practice ${target.symbol}`
  if (target.kind === 'practice_spot') return `Practice ${target.symbol}`
  if (target.kind === 'lens_track') return `Lens ${target.symbol}`
  return target.symbol
}

function sideLabel(target: WatchTarget): string {
  if (target.side === 'spot') return ''
  const lev = target.leverage ? ` ${target.leverage}x` : ''
  return `${target.side === 'long' ? 'Long' : 'Short'}${lev}`
}

export function computeWatchSnapshot(
  target: WatchTarget,
  markPrice: number | null,
  opts: {
    evaluatedAt: number
    expiresAt?: number | null
    overridePnlUsd?: number | null
    resolvedNote?: string | null
  },
): WatchSnapshot {
  const { evaluatedAt, expiresAt = null, overridePnlUsd = null, resolvedNote = null } = opts
  const dir = target.side === 'short' ? -1 : 1
  let pnlUsd: number | null = overridePnlUsd
  if (pnlUsd === null && markPrice !== null && target.entryPrice !== null && target.entryPrice > 0 && target.quantity) {
    pnlUsd = (markPrice - target.entryPrice) * target.quantity * dir - (target.fundingPaidUsd ?? 0)
  }

  let pnlPct: number | null = null
  const denom =
    target.marginUsd && target.marginUsd > 0
      ? target.marginUsd
      : target.entryPrice && target.quantity
        ? target.entryPrice * target.quantity
        : null
  if (pnlUsd !== null && denom && denom > 0) {
    pnlPct = (pnlUsd / denom) * 100
  } else if (markPrice !== null && target.entryPrice !== null && target.entryPrice > 0) {
    pnlPct = ((markPrice - target.entryPrice) / target.entryPrice) * 100 * dir
  }

  const slDistancePct = distancePctToLevel(target.side, markPrice, target.stopLoss, 'sl')
  const tpDistancePct = distancePctToLevel(target.side, markPrice, target.takeProfit, 'tp')
  const liqDistancePct = distancePctToLevel(target.side, markPrice, target.liquidationPrice, 'liq')

  const nearSl = slDistancePct !== null && slDistancePct <= NEAR_SL_PCT
  const nearTp = tpDistancePct !== null && tpDistancePct <= NEAR_TP_PCT
  const nearLiq = liqDistancePct !== null && liqDistancePct <= NEAR_LIQ_PCT

  let fundingWarning: string | null = null
  if (target.fundingAlert && target.fundingDailyUsd && Math.abs(target.fundingDailyUsd) > 0) {
    fundingWarning = `Funding ${target.fundingDailyUsd > 0 ? 'costs' : 'pays'} ~$${Math.abs(target.fundingDailyUsd).toFixed(2)}/d`
  }

  let urgency: WatchUrgency = 'normal'
  if (resolvedNote) urgency = 'resolved'
  else if (nearLiq || (slDistancePct !== null && slDistancePct <= 0.5)) urgency = 'critical'
  else if (nearSl || nearTp || Boolean(fundingWarning)) urgency = 'warning'

  // Progress bar 0..100 for Android 16 Live Update ProgressStyle:
  // If both SL/Liq (floor) and TP (ceiling) exist, show price progress along the trade plan; else fallback to 50.
  const floor = target.stopLoss ?? target.liquidationPrice
  const ceil = target.takeProfit
  let progressPct = 50
  if (markPrice !== null && floor !== null && ceil !== null && ceil !== floor) {
    const raw = ((markPrice - floor) / (ceil - floor)) * 100
    progressPct = Math.max(0, Math.min(100, Math.round(raw)))
  } else if (pnlPct !== null) {
    progressPct = Math.max(5, Math.min(95, Math.round(50 + pnlPct)))
  }

  const pnlText = fmtSignedUsd(pnlUsd)
  const pctText =
    pnlPct !== null && Number.isFinite(pnlPct) ? `(${pnlPct >= 0 ? '+' : '−'}${Math.abs(pnlPct).toFixed(1)}%)` : null
  const head = [kindPrefix(target), sideLabel(target)].filter(Boolean).join(' ')
  const prefixAlert =
    resolvedNote !== null ? '' : nearLiq ? 'LIQ RISK · ' : nearSl ? 'NEAR SL · ' : nearTp ? 'NEAR TP · ' : ''
  const titleParts = [`${prefixAlert}${head}`]
  if (pnlText) titleParts.push(`${pnlText}${pctText ? ` ${pctText}` : ''}`)
  else if (pctText) titleParts.push(pctText)
  titleParts.push(fmtPrice(markPrice))
  const title = titleParts.join(' · ')

  const bodyParts: string[] = []
  if (resolvedNote) bodyParts.push(resolvedNote)
  if (slDistancePct !== null) {
    bodyParts.push(slDistancePct <= 0 ? 'SL reached' : `SL ${slDistancePct.toFixed(1)}%`)
  }
  if (tpDistancePct !== null) {
    bodyParts.push(tpDistancePct <= 0 ? 'TP reached' : `TP ${tpDistancePct.toFixed(1)}%`)
  }
  if (liqDistancePct !== null) {
    bodyParts.push(liqDistancePct <= 0 ? 'LIQ zone' : `Liq ${liqDistancePct.toFixed(1)}%`)
  }
  if (fundingWarning) bodyParts.push(fundingWarning)
  if (expiresAt !== null && !resolvedNote) bodyParts.push(formatRemaining(expiresAt, evaluatedAt))
  if (bodyParts.length === 0) {
    bodyParts.push(target.subtitle ?? 'Monitoring price & exits')
  }

  const shortBadge = pnlText ?? (pctText ? pctText.replace(/[()]/g, '') : fmtPrice(markPrice))

  return {
    body: bodyParts.join(' · '),
    evaluatedAt,
    fundingWarning,
    liqDistancePct,
    markPrice,
    nearLiq,
    nearSl,
    nearTp,
    pnlPct,
    pnlUsd,
    progressPct,
    shortBadge,
    slDistancePct,
    title,
    tpDistancePct,
    urgency,
  }
}

export function shouldPushWatchUpdate(
  prev: WatchSnapshot | null,
  next: WatchSnapshot,
  lastPushAt: number,
  nowMs: number,
): boolean {
  if (!prev) return true
  if (next.urgency === 'resolved') return prev.urgency !== 'resolved'
  if (next.urgency === 'critical' && prev.urgency !== 'critical') return true
  if (next.urgency === 'warning' && prev.urgency === 'normal') return true
  if (next.nearSl && !prev.nearSl) return true
  if (next.nearTp && !prev.nearTp) return true
  if (next.nearLiq && !prev.nearLiq) return true
  if (next.fundingWarning && next.fundingWarning !== prev.fundingWarning) return true
  if (nowMs - lastPushAt >= WATCH_PERIODIC_PUSH_MS) return true
  if (
    prev.markPrice !== null &&
    next.markPrice !== null &&
    prev.markPrice > 0 &&
    Math.abs((next.markPrice - prev.markPrice) / prev.markPrice) * 100 >= WATCH_PRICE_DELTA_PCT
  ) {
    return true
  }
  return false
}
