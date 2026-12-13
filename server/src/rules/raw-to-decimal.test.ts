import { describe, expect, it } from 'vitest'

import { percentOfRaw, rawToDecimal } from './amount'

describe('rawToDecimal', () => {
  it.each([
    ['12345', 3, '12.345'],
    ['1000000', 6, '1'],
    ['5', 6, '0.000005'],
    ['0', 6, '0'],
    ['42', 0, '42'],
    ['123456789012345678', 9, '123456789.012345678'],
  ])('%s with %i decimals is %s', (raw, decimals, expected) => {
    expect(rawToDecimal(raw, decimals)).toBe(expected)
  })
})

describe('percentOfRaw', () => {
  it('takes a share of a raw amount and rounds down, never above the balance', () => {
    expect(percentOfRaw(1001n, 50)).toBe(500n)
    expect(percentOfRaw(1001n, 100)).toBe(1001n)
    expect(percentOfRaw(3n, 25)).toBe(0n)
  })
  it('handles amounts beyond 2^53 exactly', () => {
    expect(percentOfRaw(9_007_199_254_740_993n * 10n, 50)).toBe(45_035_996_273_704_965n)
  })
})
