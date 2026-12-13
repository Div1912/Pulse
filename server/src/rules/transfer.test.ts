import { describe, expect, it } from 'vitest'

import { cleanPayExtras, lookAlikeOf, toRaw } from './transfer'

describe('send rules', () => {
  it('turns decimal text into raw units', () => {
    expect(toRaw('1.5', 6)).toBe(1_500_000n)
    expect(toRaw('0.000000001', 9)).toBe(1n)
    expect(toRaw('2', 0)).toBe(2n)
  })
  it('refuses bad amounts', () => {
    expect(toRaw('1.1234567', 6)).toBeNull()
    expect(toRaw('0', 6)).toBeNull()
    expect(toRaw('-1', 6)).toBeNull()
    expect(toRaw('1e3', 6)).toBeNull()
    expect(toRaw('', 6)).toBeNull()
  })
  it('spots an address that imitates one you used', () => {
    const real = 'Abcd1111111111111111111111111111111111Wxyz'
    const fake = 'Abcd9999999999999999999999999999999999Wxyz'
    expect(lookAlikeOf(fake, [real])).toBe(real)
    expect(lookAlikeOf(real, [real])).toBeNull()
    expect(lookAlikeOf('Zzzz9999999999999999999999999999999999Wxyz', [real])).toBeNull()
  })
  it('checks Solana Pay extras', () => {
    expect(cleanPayExtras(['11111111111111111111111111111111'], 'Order 7')).toEqual({
      memo: 'Order 7',
      references: ['11111111111111111111111111111111'],
    })
    expect(cleanPayExtras(['nope'], null)).toHaveProperty('error')
    expect(cleanPayExtras([], 'x'.repeat(201))).toHaveProperty('error')
  })
})
