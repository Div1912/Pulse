import { describe, expect, it } from 'vitest'

import { lamportsToUsd, percentOfRaw, rawToDecimal, usdToLamports } from './amount'

describe('rawToDecimal / percentOfRaw', () => {
  it('formats without floats', () => {
    expect(rawToDecimal('12345', 3)).toBe('12.345')
    expect(rawToDecimal('100000000', 9)).toBe('0.1')
    expect(rawToDecimal('5', 6)).toBe('0.000005')
  })
  it('rounds a share down', () => {
    expect(percentOfRaw(101n, 50)).toBe(50n)
  })
})

describe('usdToLamports', () => {
  it('converts at the SOL price and rounds down', () => {
    expect(usdToLamports(20, 100)).toBe(200_000_000n)
    expect(usdToLamports(10, 150)).toBe(66_666_666n)
  })
  it('round-trips back to dollars', () => {
    expect(lamportsToUsd(200_000_000n, 100)).toBeCloseTo(20, 9)
  })
})
