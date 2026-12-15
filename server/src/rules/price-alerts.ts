import type { PriceAlert } from '../api-types'

export const MAX_PRICE_ALERTS_PER_USER = 50
/** Ignore ticks older than 2 minutes so stale quotes never fire false alerts. */
export const MAX_TICK_STALENESS_MS = 2 * 60_000
export const DEFAULT_COOLDOWN_MIN = 15

export interface PriceSample {
  at: number
  price: number
}

export interface PriceAlertEvalResult {
  fired: boolean
  nextEnabled: boolean
  nextLastFiredAt: number | null
  nextLastPriceUsd: number
  title?: string
  caption?: string
}

function fmtPrice(p: number): string {
  if (p >= 100) return `$${p.toFixed(2)}`
  if (p >= 1) return `$${p.toFixed(3)}`
  return `$${p.toPrecision(4)}`
}

/**
 * Pure price-alert evaluation rule (M1):
 * - Ignores disabled alerts or stale ticks (> 2 min old).
 * - Crossing (`above` / `below`) requires previous price on the other side, so creating an alert never fires immediately.
 * - `% move` checks against the oldest sample inside `windowMin` (or `lastPriceUsd` fallback).
 * - One-shot alerts disable themselves after firing; repeating alerts respect `cooldownMin`.
 */
export function evaluatePriceAlert(
  alert: PriceAlert,
  tickPrice: number,
  tickAt: number,
  samples: readonly PriceSample[],
  now = Date.now(),
): PriceAlertEvalResult {
  const unchanged: PriceAlertEvalResult = {
    fired: false,
    nextEnabled: alert.enabled,
    nextLastFiredAt: alert.lastFiredAt,
    nextLastPriceUsd: alert.lastPriceUsd ?? tickPrice,
  }
  if (!alert.enabled || !Number.isFinite(tickPrice) || tickPrice <= 0) return unchanged
  if (now - tickAt > MAX_TICK_STALENESS_MS) return unchanged

  // Cooldown check for repeating alerts.
  if (alert.lastFiredAt !== null) {
    const cooldownMs = Math.max(1, alert.cooldownMin || DEFAULT_COOLDOWN_MIN) * 60_000
    if (now - alert.lastFiredAt < cooldownMs) {
      return { ...unchanged, nextLastPriceUsd: tickPrice }
    }
  }

  // First observation seeds `lastPriceUsd` without firing.
  if (alert.lastPriceUsd === null) {
    return { ...unchanged, nextLastPriceUsd: tickPrice }
  }

  const prev = alert.lastPriceUsd
  let triggered = false
  let title = ''
  let caption = ''

  if (alert.direction === 'above' && alert.targetPriceUsd !== null && alert.targetPriceUsd > 0) {
    if (prev < alert.targetPriceUsd && tickPrice >= alert.targetPriceUsd) {
      triggered = true
      title = `${alert.symbol} crossed above ${fmtPrice(alert.targetPriceUsd)}`
      caption = `Now trading at ${fmtPrice(tickPrice)}. Tap to open ${alert.symbol}.`
    }
  } else if (alert.direction === 'below' && alert.targetPriceUsd !== null && alert.targetPriceUsd > 0) {
    if (prev > alert.targetPriceUsd && tickPrice <= alert.targetPriceUsd) {
      triggered = true
      title = `${alert.symbol} dropped below ${fmtPrice(alert.targetPriceUsd)}`
      caption = `Now trading at ${fmtPrice(tickPrice)}. Tap to open ${alert.symbol}.`
    }
  } else if (alert.direction === 'move_pct' && alert.pct !== null && alert.pct > 0) {
    const windowMs = Math.max(1, alert.windowMin ?? 15) * 60_000
    const cutoff = now - windowMs
    const inWindow = samples.filter((s) => s.at >= cutoff && s.price > 0)
    const ref = inWindow.length > 0 ? inWindow[0]!.price : prev
    if (ref > 0) {
      const movePct = ((tickPrice - ref) / ref) * 100
      if (Math.abs(movePct) >= alert.pct) {
        triggered = true
        const dirWord = movePct >= 0 ? 'up' : 'down'
        const sign = movePct >= 0 ? '+' : ''
        title = `${alert.symbol} moved ${dirWord} ${sign}${movePct.toFixed(1)}%`
        caption = `Now ${fmtPrice(tickPrice)} over the last ${alert.windowMin ?? 15} min.`
      }
    }
  }

  if (!triggered) {
    return { ...unchanged, nextLastPriceUsd: tickPrice }
  }

  return {
    caption,
    fired: true,
    nextEnabled: alert.repeat,
    nextLastFiredAt: now,
    nextLastPriceUsd: tickPrice,
    title,
  }
}
