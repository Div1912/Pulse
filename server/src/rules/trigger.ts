import { SL_CHOICES, TP_CHOICES, TRAIL_CHOICES, targets } from './exits'

/** Jupiter rejects trigger deposits under $10 (Trigger V2 docs). */
export const MIN_ORDER_USD = 10
/** Every Jupiter trigger order needs an expiry; Pulse orders last 90 days. */
export const ORDER_DAYS = 90
/** Minimum stop-loss distance from live price (0.5%) so an order does not fire immediately on noise. */
export const MIN_SL_GAP_FRACTION = 0.005
/** Maximum take-profit multiple relative to live price (100x) to reject typo inputs. */
export const MAX_TP_MULTIPLE = 100

export type ExitChoice =
  | { kind: 'oco'; slPct: number; tpPct: number }
  | { kind: 'exact_oco'; slPriceUsd: number; tpPriceUsd: number }
  | { kind: 'trail'; trailPct: number }

export type ExactExitResult =
  { ok: true; value: { kind: 'exact_oco'; slPriceUsd: number; tpPriceUsd: number } } | { ok: false; reason: string }

/** Checks the person's preset choice against the levels Pulse offers. Returns null when it is not one of them. */
export function parseExitChoice(body: { slPct?: unknown; tpPct?: unknown; trailPct?: unknown }): ExitChoice | null {
  const trail = Number(body.trailPct)
  if (body.trailPct !== undefined && body.trailPct !== null) {
    return (TRAIL_CHOICES as readonly number[]).includes(trail) ? { kind: 'trail', trailPct: trail } : null
  }
  const tp = Number(body.tpPct)
  const sl = Number(body.slPct)
  if (!(TP_CHOICES as readonly number[]).includes(tp) || !(SL_CHOICES as readonly number[]).includes(sl)) return null
  return { kind: 'oco', slPct: sl, tpPct: tp }
}

/**
 * Validates exact TP and SL price levels against the live price.
 * Enforces `sl < price < tp`, a minimum 0.5% stop gap below live price, and TP <= 100x live price.
 */
export function parseExactExit(
  body: { slPriceUsd?: unknown; tpPriceUsd?: unknown },
  priceUsd: number,
): ExactExitResult {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
    return { ok: false, reason: 'Live token price is unavailable to validate exact exit levels.' }
  }
  const sl = Number(body.slPriceUsd)
  const tp = Number(body.tpPriceUsd)
  if (!Number.isFinite(sl) || sl <= 0 || !Number.isFinite(tp) || tp <= 0) {
    return { ok: false, reason: 'Both stop-loss and take-profit prices must be positive numbers.' }
  }
  if (sl >= priceUsd) {
    return { ok: false, reason: 'Stop-loss must be strictly below the current price.' }
  }
  if ((priceUsd - sl) / priceUsd < MIN_SL_GAP_FRACTION) {
    return { ok: false, reason: 'Stop-loss is too close to the current price (minimum 0.5% gap).' }
  }
  if (tp <= priceUsd) {
    return { ok: false, reason: 'Take-profit must be strictly above the current price.' }
  }
  if (tp / priceUsd > MAX_TP_MULTIPLE) {
    return { ok: false, reason: `Take-profit cannot exceed ${MAX_TP_MULTIPLE}x the current price.` }
  }
  return { ok: true, value: { kind: 'exact_oco', slPriceUsd: sl, tpPriceUsd: tp } }
}

/** Validates optional exact TP/SL levels for Pulse exit alerts (at least one of TP or SL required). */
export function parseExactAlertLevels(
  body: { slPriceUsd?: unknown; tpPriceUsd?: unknown },
  priceUsd: number,
):
  | { ok: true; slPct: number | null; slPriceUsd: number | null; tpPct: number | null; tpPriceUsd: number | null }
  | { ok: false; reason: string } {
  if (!Number.isFinite(priceUsd) || priceUsd <= 0) {
    return { ok: false, reason: 'Live token price is unavailable to validate exact exit levels.' }
  }
  const hasSl = body.slPriceUsd !== undefined && body.slPriceUsd !== null
  const hasTp = body.tpPriceUsd !== undefined && body.tpPriceUsd !== null
  if (!hasSl && !hasTp) {
    return { ok: false, reason: 'Provide at least a take-profit or stop-loss price.' }
  }
  let slPriceUsd: number | null = null
  let slPct: number | null = null
  if (hasSl) {
    const sl = Number(body.slPriceUsd)
    if (!Number.isFinite(sl) || sl <= 0) return { ok: false, reason: 'Stop-loss price must be a positive number.' }
    if (sl >= priceUsd) return { ok: false, reason: 'Stop-loss must be strictly below the current price.' }
    if ((priceUsd - sl) / priceUsd < MIN_SL_GAP_FRACTION) {
      return { ok: false, reason: 'Stop-loss is too close to the current price (minimum 0.5% gap).' }
    }
    slPriceUsd = sl
    slPct = Math.round(((priceUsd - sl) / priceUsd) * 1000) / 10
  }
  let tpPriceUsd: number | null = null
  let tpPct: number | null = null
  if (hasTp) {
    const tp = Number(body.tpPriceUsd)
    if (!Number.isFinite(tp) || tp <= 0) return { ok: false, reason: 'Take-profit price must be a positive number.' }
    if (tp <= priceUsd) return { ok: false, reason: 'Take-profit must be strictly above the current price.' }
    if (tp / priceUsd > MAX_TP_MULTIPLE) {
      return { ok: false, reason: `Take-profit cannot exceed ${MAX_TP_MULTIPLE}x the current price.` }
    }
    tpPriceUsd = tp
    tpPct = Math.round(((tp - priceUsd) / priceUsd) * 1000) / 10
  }
  return { ok: true, slPct, slPriceUsd, tpPct, tpPriceUsd }
}

/** Jupiter order levels from the price now: exact OCO, preset OCO, or a trailing stop in basis points. */
export function orderLevels(choice: ExitChoice, priceUsd: number) {
  if (choice.kind === 'trail') return { kind: 'trail' as const, trailingBps: choice.trailPct * 100 }
  if (choice.kind === 'exact_oco') {
    return { kind: 'oco' as const, slPriceUsd: choice.slPriceUsd, tpPriceUsd: choice.tpPriceUsd }
  }
  const t = targets(priceUsd, choice.tpPct, choice.slPct)
  return { kind: 'oco' as const, slPriceUsd: t.slPriceUsd as number, tpPriceUsd: t.tpPriceUsd as number }
}

/** A Solana signature or ed25519 signed-message output: the last 64 bytes are the signature. */
export function signatureBytes(signed: number[]): Uint8Array | null {
  if (signed.length < 64 || !signed.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return null
  return Uint8Array.from(signed.slice(signed.length - 64))
}
