import { describe, expect, it } from 'vitest'

import { exitAlertText, hit, targets } from './exits'

describe('targets', () => {
  it('turns percentages into prices', () => {
    const t = targets(2, 50, 20)
    expect(t.tpPriceUsd).toBeCloseTo(3, 9)
    expect(t.slPriceUsd).toBeCloseTo(1.6, 9)
  })
  it('leaves a side null when it is off', () => {
    expect(targets(2, null, 20).tpPriceUsd).toBeNull()
    expect(targets(2, 50, null).slPriceUsd).toBeNull()
  })
})

describe('hit', () => {
  const levels = { slPriceUsd: 1.6, tpPriceUsd: 3 }
  it('fires at or beyond a target', () => {
    expect(hit(levels, 3)).toBe('tp')
    expect(hit(levels, 3.5)).toBe('tp')
    expect(hit(levels, 1.6)).toBe('sl')
    expect(hit(levels, 1)).toBe('sl')
  })
  it('stays quiet in between and with both sides off', () => {
    expect(hit(levels, 2)).toBeNull()
    expect(hit({ slPriceUsd: null, tpPriceUsd: null }, 100)).toBeNull()
  })
})

describe('exitAlertText', () => {
  it('words the alert', () => {
    expect(exitAlertText('tp', 'KITE', 50, 20).title).toBe('$KITE hit take-profit +50%')
    expect(exitAlertText('sl', 'KITE', 50, 20).title).toBe('$KITE hit stop-loss −20%')
  })
})
