import { describe, expect, it } from 'vitest'

import {
  closeReturn,
  exitReached,
  fundingFraction,
  liquidationPrice,
  modeCap,
  planOrder,
  stopBeforeLiquidation,
  type OrderInput,
  type PracticePerp,
} from './perps'

const order: OrderInput = {
  leverage: 2,
  marginUsd: 50,
  mark: 100,
  mode: 'protect',
  side: 'long',
  stopLoss: 95,
  takeProfit: 110,
  takerFee: 0.0005,
  venueMaxLeverage: 20,
}

describe('perps', () => {
  it('caps leverage by mode and venue', () => {
    expect(modeCap('protect', 20)).toBe(3)
    expect(modeCap('smart', 5)).toBe(5)
    expect(modeCap('pro', 20)).toBe(20)
  })

  it('plans a valid order with size, fee and a price limit', () => {
    const p = planOrder(order)
    expect(p.ok && p.notionalUsd).toBe(100)
    expect(p.ok && p.quantity).toBeCloseTo(1)
    expect(p.ok && p.feeUsd).toBeCloseTo(0.05)
    expect(p.ok && p.worstPrice).toBeCloseTo(101)
    const short = planOrder({ ...order, side: 'short', stopLoss: 105, takeProfit: 90 })
    expect(short.ok && short.worstPrice).toBeCloseTo(99)
  })

  it('refuses what a mode does not allow', () => {
    expect(planOrder({ ...order, leverage: 5 })).toMatchObject({ code: 'bad_leverage', ok: false })
    expect(planOrder({ ...order, stopLoss: null })).toMatchObject({ code: 'stop_required', ok: false })
    expect(planOrder({ ...order, mode: 'smart', stopLoss: null }).ok).toBe(true)
    expect(planOrder({ ...order, stopLoss: 101 })).toMatchObject({ code: 'bad_stop' })
    expect(planOrder({ ...order, takeProfit: 99 })).toMatchObject({ code: 'bad_take_profit' })
    expect(planOrder({ ...order, marginUsd: 1 })).toMatchObject({ code: 'bad_amount' })
    expect(planOrder({ ...order, mark: 0 })).toMatchObject({ code: 'no_price' })
  })

  it('checks a stop sits before liquidation', () => {
    expect(stopBeforeLiquidation('long', 95, 90)).toBe(true)
    expect(stopBeforeLiquidation('long', 85, 90)).toBe(false)
    expect(stopBeforeLiquidation('short', 105, 110)).toBe(true)
  })

  it('reads funding as a fraction only when it fits the cap', () => {
    expect(fundingFraction(0.0001, 0.0005, 0.05)).toBe(0.0001)
    expect(fundingFraction(0.01, 0.0005, 0.05)).toBeCloseTo(0.0001)
    expect(fundingFraction(3, 0.0005, 0.05)).toBeNull()
  })

  it('prices practice liquidation and exits', () => {
    // 2x long, maintenance 50% of margin: closes after losing 25% of the price.
    expect(liquidationPrice('long', 100, 2, 50)).toBeCloseTo(75)
    expect(liquidationPrice('short', 100, 4, 50)).toBeCloseTo(112.5)
    const p: PracticePerp = {
      entry: 100,
      id: 'a',
      leverage: 2,
      liquidation: 75,
      marginUsd: 50,
      openedAt: 0,
      side: 'long',
      size: 1,
      stopLoss: 95,
      symbol: 'SOL',
      takeProfit: 110,
    }
    expect(exitReached(p, 100)).toBeNull()
    expect(exitReached(p, 94)).toBe('stop_loss')
    expect(exitReached(p, 70)).toBe('liquidated')
    expect(exitReached(p, 111)).toBe('take_profit')
    expect(closeReturn(p, 110, 0.0005, 'take_profit').pnl).toBeCloseTo(9.945)
    expect(closeReturn(p, 70, 0.0005, 'liquidated')).toEqual({ back: 0, pnl: -50 })
  })
})
