export type PriorityLevel = 'low' | 'normal' | 'high'

export const MIN_SLIPPAGE_BPS = 10 // 0.1%
export const MAX_SLIPPAGE_BPS = 1000 // 10%
export const WARN_SLIPPAGE_BPS = 300 // 3%

export interface ValidatedTradeSettings {
  slippageBps: number | null
  priorityLevel: PriorityLevel
  highSlippageWarning: boolean
}

export type TradeSettingsResult = { ok: true; value: ValidatedTradeSettings } | { ok: false; reason: string }

/** Server-side validation of optional slippageBps and priorityLevel on swap endpoints (T2). */
export function validateTradeSettings(body: { priorityLevel?: unknown; slippageBps?: unknown }): TradeSettingsResult {
  let slippageBps: number | null = null
  if (body.slippageBps !== undefined && body.slippageBps !== null) {
    const bps = Number(body.slippageBps)
    if (!Number.isFinite(bps) || !Number.isInteger(bps)) {
      return { ok: false, reason: 'Slippage must be a whole number in basis points.' }
    }
    if (bps < MIN_SLIPPAGE_BPS || bps > MAX_SLIPPAGE_BPS) {
      return {
        ok: false,
        reason: `Slippage must be between ${(MIN_SLIPPAGE_BPS / 100).toFixed(1)}% and ${(MAX_SLIPPAGE_BPS / 100).toFixed(0)}%.`,
      }
    }
    slippageBps = bps
  }

  let priorityLevel: PriorityLevel = 'normal'
  if (body.priorityLevel !== undefined && body.priorityLevel !== null) {
    if (body.priorityLevel !== 'low' && body.priorityLevel !== 'normal' && body.priorityLevel !== 'high') {
      return { ok: false, reason: 'Priority fee level must be low, normal, or high.' }
    }
    priorityLevel = body.priorityLevel
  }

  return {
    ok: true,
    value: {
      highSlippageWarning: slippageBps !== null && slippageBps > WARN_SLIPPAGE_BPS,
      priorityLevel,
      slippageBps,
    },
  }
}
