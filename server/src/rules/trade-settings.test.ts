import { describe, expect, it } from 'vitest'

import { validateTradeSettings } from './trade-settings'

describe('trade-settings validation (T2)', () => {
  it('accepts auto slippage and valid custom bps', () => {
    expect(validateTradeSettings({})).toEqual({
      ok: true,
      value: { highSlippageWarning: false, priorityLevel: 'normal', slippageBps: null },
    })
    expect(validateTradeSettings({ priorityLevel: 'high', slippageBps: 100 })).toEqual({
      ok: true,
      value: { highSlippageWarning: false, priorityLevel: 'high', slippageBps: 100 },
    })
  })

  it('flags high slippage warning above 3% and rejects above 10% cap', () => {
    const warn = validateTradeSettings({ slippageBps: 450 })
    expect(warn.ok).toBe(true)
    if (warn.ok) expect(warn.value.highSlippageWarning).toBe(true)

    expect(validateTradeSettings({ slippageBps: 1500 }).ok).toBe(false)
    expect(validateTradeSettings({ slippageBps: 5 }).ok).toBe(false)
    expect(validateTradeSettings({ priorityLevel: 'turbo' }).ok).toBe(false)
  })
})
