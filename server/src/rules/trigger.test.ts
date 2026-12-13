import { describe, expect, it } from 'vitest'

import { orderLevels, parseExitChoice, signatureBytes } from './trigger'

describe('trigger rules', () => {
  it('accepts only the offered levels', () => {
    expect(parseExitChoice({ slPct: 20, tpPct: 50 })).toEqual({ kind: 'oco', slPct: 20, tpPct: 50 })
    expect(parseExitChoice({ trailPct: 15 })).toEqual({ kind: 'trail', trailPct: 15 })
    expect(parseExitChoice({ slPct: 21, tpPct: 50 })).toBeNull()
    expect(parseExitChoice({ trailPct: 0.1 })).toBeNull()
  })
  it('turns them into Jupiter levels', () => {
    const oco = orderLevels({ kind: 'oco', slPct: 20, tpPct: 50 }, 2)
    expect(oco.kind).toBe('oco')
    if (oco.kind === 'oco') {
      expect(oco.tpPriceUsd).toBeCloseTo(3, 9)
      expect(oco.slPriceUsd).toBeCloseTo(1.6, 9)
    }
    expect(orderLevels({ kind: 'trail', trailPct: 15 }, 2)).toEqual({ kind: 'trail', trailingBps: 1500 })
  })
  it('takes the signature from a signed message', () => {
    const msg = [...new Array(10).fill(7), ...new Array(64).fill(9)]
    expect(signatureBytes(msg)?.every((b) => b === 9)).toBe(true)
    expect(signatureBytes(new Array(64).fill(1))?.length).toBe(64)
    expect(signatureBytes([1, 2, 3])).toBeNull()
  })
})
