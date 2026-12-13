import { describe, expect, it } from 'vitest'

import { priceCheck } from './price-check'

describe('price check (PRODUCT §7.2)', () => {
  it('passes at equal prices', () => {
    expect(priceCheck(1, 1)).toEqual({ diffPct: 0, ok: true })
  })
  it('passes exactly at 3% either way', () => {
    expect(priceCheck(1.03, 1)?.ok).toBe(true)
    expect(priceCheck(0.97, 1)?.ok).toBe(true)
  })
  it('fails above 3% either way', () => {
    expect(priceCheck(1.031, 1)?.ok).toBe(false)
    expect(priceCheck(0.96, 1)?.ok).toBe(false)
  })
  it('signs the difference', () => {
    expect(priceCheck(1.1, 1)?.diffPct).toBeCloseTo(10)
    expect(priceCheck(0.9, 1)?.diffPct).toBeCloseTo(-10)
  })
  it('refuses to judge when a price is missing or invalid', () => {
    expect(priceCheck(0, 1)).toBeNull()
    expect(priceCheck(1, Number.NaN)).toBeNull()
  })
})
