import { describe, expect, it } from 'vitest'

import { creditState } from './credit'

describe('CoinGecko credit budget', () => {
  it('reads /key and sets the level', () => {
    expect(
      creditState({
        current_remaining_monthly_calls: 999968,
        current_total_monthly_calls: 32,
        monthly_call_credit: 1000000,
        plan: 'Analyst',
      }),
    ).toEqual({ level: 'ok', plan: 'Analyst', remaining: 999968, usedPct: 0 })
    expect(creditState({ current_total_monthly_calls: 850, monthly_call_credit: 1000 }).level).toBe('high')
    expect(creditState({ current_total_monthly_calls: 960, monthly_call_credit: 1000 }).level).toBe('critical')
    expect(creditState({}).level).toBe('ok')
  })
})
