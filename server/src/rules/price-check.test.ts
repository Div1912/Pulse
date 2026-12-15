import { describe, expect, it } from 'vitest'

import { effectiveBuyPrice, effectiveSellPrice, priceCheck } from './price-check'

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
  it('strips disclosed Jupiter gasless rent/gas fee on small swaps without bypassing 3% guard', () => {
    // $1 USDC -> 5.231 JUP with 530 bps gasless fee (ATA rent + gas) when JUP spot is $0.183
    const buyPrice = effectiveBuyPrice(1, 5.231, { feeBps: 530, gasless: true })
    expect(priceCheck(buyPrice, 0.183)?.ok).toBe(true)

    // Non-gasless quote with the same 5% gap still fails
    const nonGasless = effectiveBuyPrice(1, 5.231, { feeBps: 530, gasless: false })
    expect(priceCheck(nonGasless, 0.183)?.ok).toBe(false)

    // Absurdly high gasless fee (>15%) is still blocked
    const absurdFee = effectiveBuyPrice(1, 4.0, { feeBps: 2000, gasless: true })
    expect(priceCheck(absurdFee, 0.183)?.ok).toBe(false)

    // Small gasless sell reverses disclosed fee cleanly (5.231 * $0.183 * (1 - 0.053) ≈ $0.9065 received)
    const sellPrice = effectiveSellPrice(0.9065, 5.231, { feeBps: 530, gasless: true })
    expect(priceCheck(sellPrice, 0.183)?.ok).toBe(true)
  })
})
