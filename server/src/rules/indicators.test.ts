import { describe, expect, it } from 'vitest'

import { computeEMA, computeSMA, computeVWAP, type OhlcvCandle } from '../../../src/shared/indicators'

describe('chart indicators (R2)', () => {
  it('computes exact SMA against known values', () => {
    const sma = computeSMA([10, 20, 30, 40, 50], 3)
    expect(sma).toEqual([null, null, 20, 30, 40])
  })

  it('computes exact EMA seeded with initial SMA', () => {
    const ema = computeEMA([10, 20, 30, 40], 3)
    expect(ema[0]).toBeNull()
    expect(ema[1]).toBeNull()
    expect(ema[2]).toBeCloseTo(20, 6)
    // k = 2/(3+1) = 0.5 => 40*0.5 + 20*0.5 = 30
    expect(ema[3]).toBeCloseTo(30, 6)
  })

  it('computes cumulative VWAP from OHLCV candles', () => {
    const candles: OhlcvCandle[] = [
      [1, 10, 12, 8, 10, 100], // typical = 10, PV = 1000
      [2, 10, 16, 12, 14, 300], // typical = 14, PV = 4200 -> cumPV=5200 / 400 = 13
    ]
    const vwap = computeVWAP(candles)
    expect(vwap[0]).toBeCloseTo(10, 6)
    expect(vwap[1]).toBeCloseTo(13, 6)
  })
})
