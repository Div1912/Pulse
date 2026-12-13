import { SL_CHOICES, TP_CHOICES, TRAIL_CHOICES, targets } from './exits'

/** Jupiter rejects trigger deposits under $10 (Trigger V2 docs). */
export const MIN_ORDER_USD = 10
/** Every Jupiter trigger order needs an expiry; Pulse orders last 90 days. */
export const ORDER_DAYS = 90

export type ExitChoice = { kind: 'oco'; slPct: number; tpPct: number } | { kind: 'trail'; trailPct: number }

/** Checks the person's choice against the levels Pulse offers. Returns null when it is not one of them. */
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

/** Jupiter order levels from the price now: OCO TP above / SL below, or a trailing stop in basis points. */
export function orderLevels(choice: ExitChoice, priceUsd: number) {
  if (choice.kind === 'trail') return { kind: 'trail' as const, trailingBps: choice.trailPct * 100 }
  const t = targets(priceUsd, choice.tpPct, choice.slPct)
  return { kind: 'oco' as const, slPriceUsd: t.slPriceUsd as number, tpPriceUsd: t.tpPriceUsd as number }
}

/** A Solana signature or ed25519 signed-message output: the last 64 bytes are the signature. */
export function signatureBytes(signed: number[]): Uint8Array | null {
  if (signed.length < 64 || !signed.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) return null
  return Uint8Array.from(signed.slice(signed.length - 64))
}
