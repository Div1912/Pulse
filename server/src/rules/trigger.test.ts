import { describe, expect, it } from 'vitest'

import { orderLevels, parseExactAlertLevels, parseExactExit, parseExitChoice, signatureBytes } from './trigger'

describe('trigger rules', () => {
  it('accepts only the offered preset levels', () => {
    expect(parseExitChoice({ slPct: 20, tpPct: 50 })).toEqual({ kind: 'oco', slPct: 20, tpPct: 50 })
    expect(parseExitChoice({ trailPct: 15 })).toEqual({ kind: 'trail', trailPct: 15 })
    expect(parseExitChoice({ slPct: 21, tpPct: 50 })).toBeNull()
    expect(parseExitChoice({ trailPct: 0.1 })).toBeNull()
  })

  it('passes exact levels unchanged to Jupiter', () => {
    const parsed = parseExactExit({ slPriceUsd: 0.82, tpPriceUsd: 1.45 }, 1.0)
    expect(parsed).toEqual({ ok: true, value: { kind: 'exact_oco', slPriceUsd: 0.82, tpPriceUsd: 1.45 } })
    if (parsed.ok) {
      expect(orderLevels(parsed.value, 1.0)).toEqual({ kind: 'oco', slPriceUsd: 0.82, tpPriceUsd: 1.45 })
    }
  })

  it('rejects sl >= price, too-tight sl, tp <= price, and absurd tp', () => {
    expect(parseExactExit({ slPriceUsd: 1.0, tpPriceUsd: 1.5 }, 1.0).ok).toBe(false)
    expect(parseExactExit({ slPriceUsd: 1.05, tpPriceUsd: 1.5 }, 1.0).ok).toBe(false)
    expect(parseExactExit({ slPriceUsd: 0.998, tpPriceUsd: 1.5 }, 1.0).ok).toBe(false)
    expect(parseExactExit({ slPriceUsd: 0.82, tpPriceUsd: 1.0 }, 1.0).ok).toBe(false)
    expect(parseExactExit({ slPriceUsd: 0.82, tpPriceUsd: 0.9 }, 1.0).ok).toBe(false)
    expect(parseExactExit({ slPriceUsd: 0.82, tpPriceUsd: 150 }, 1.0).ok).toBe(false)
  })

  it('validates single-sided or dual exact alert levels', () => {
    const both = parseExactAlertLevels({ slPriceUsd: 0.82, tpPriceUsd: 1.3 }, 1.0)
    expect(both).toEqual({ ok: true, slPct: 18, slPriceUsd: 0.82, tpPct: 30, tpPriceUsd: 1.3 })
    expect(parseExactAlertLevels({ slPriceUsd: 0.82 }, 1.0).ok).toBe(true)
    expect(parseExactAlertLevels({ tpPriceUsd: 1.3 }, 1.0).ok).toBe(true)
    expect(parseExactAlertLevels({}, 1.0).ok).toBe(false)
  })

  it('turns presets into Jupiter levels', () => {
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
