/**
 * CoinGecko credit budget (plan §06: "usage watched with /key"). Live streams cost 0.1 credit per message, so they are
 * paused when the month's credits run low and resumed when there is room again; REST keeps working either way.
 */
export const HIGH_PCT = 80
export const CRITICAL_PCT = 95

export type CreditLevel = 'ok' | 'high' | 'critical'

export interface KeyUsage {
  plan?: string
  monthly_call_credit?: number
  current_total_monthly_calls?: number
  current_remaining_monthly_calls?: number
  rate_limit_request_per_minute?: number
}

export interface CreditState {
  plan: string | null
  usedPct: number | null
  remaining: number | null
  level: CreditLevel
}

export function creditState(usage: KeyUsage): CreditState {
  const credit = usage.monthly_call_credit
  const used = usage.current_total_monthly_calls
  const usedPct =
    typeof credit === 'number' && credit > 0 && typeof used === 'number'
      ? Math.round((used / credit) * 1000) / 10
      : null
  const level: CreditLevel =
    usedPct === null ? 'ok' : usedPct >= CRITICAL_PCT ? 'critical' : usedPct >= HIGH_PCT ? 'high' : 'ok'
  return {
    level,
    plan: usage.plan ?? null,
    remaining: typeof usage.current_remaining_monthly_calls === 'number' ? usage.current_remaining_monthly_calls : null,
    usedPct,
  }
}
