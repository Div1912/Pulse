import { describe, expect, it } from 'vitest'

import { rawToDecimal } from './amount'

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
