import { describe, expect, it } from 'vitest'

import {
  closeReturn,
  exitReached,
  feeBudgetCheck,
  fillFromLots,
  fundingAlert,
  istMonthStart,
  fundingDue,
  liquidationFromMargin,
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

  it('reads a fill from lot deltas and keeps the fee only when its units are clear', () => {
    const m = { baseLotsDecimals: 2, makerFee: 0.0001, takerFee: 0.0005 }
    // 1.50 units bought for $150.00 (quote lots 150_000_000), fee $0.075 sent as quote lots.
    const f = fillFromLots(
      [{ baseLotsDelta: '150', fees: '75000', liquidity: 'taker', quoteLotsDelta: '-150000000' }],
      m,
    )
    expect(f).toMatchObject({ avgPrice: 100, side: 'buy', size: 1.5, taker: true })
    expect(f?.feeUsd).toBeCloseTo(0.075)
    expect(
      fillFromLots([{ baseLotsDelta: '-150', fees: '0.075', liquidity: 'taker', quoteLotsDelta: '150000000' }], m)
        ?.feeUsd,
    ).toBeCloseTo(0.075)
    expect(
      fillFromLots([{ baseLotsDelta: '150', fees: '999', liquidity: 'taker', quoteLotsDelta: '150000000' }], m)?.feeUsd,
    ).toBeNull()
    expect(fillFromLots([], m)).toBeNull()
  })

  it('charges funding per whole interval and flags unknown rates', () => {
    const p = { openedAt: 0, side: 'long' as const, size: 2 }
    const h = 3_600_000
    expect(fundingDue(p, 0.0001, 100, h, h * 2.5)).toEqual({ fundedTo: h * 2, gap: false, paid: 0.04 })
    expect(fundingDue({ ...p, side: 'short' }, 0.0001, 100, h, h).paid).toBeCloseTo(-0.02)
    expect(fundingDue(p, null, 100, h, h * 3)).toEqual({ fundedTo: h * 3, gap: true, paid: 0 })
    expect(fundingDue({ ...p, fundedTo: h }, 0.0001, 100, h, h * 1.5).paid).toBe(0)
    expect(liquidationFromMargin({ entry: 100, side: 'long', size: 1 }, 50, 50)).toBeCloseTo(75)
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
  it('applies the fee budget by mode', () => {
    expect(feeBudgetCheck('protect', null, 100, 1)).toEqual({ status: 'ok' })
    expect(feeBudgetCheck('protect', 10, 9.5, 0.4).status).toBe('ok')
    expect(feeBudgetCheck('protect', 10, 9.5, 1).status).toBe('block')
    expect(feeBudgetCheck('smart', 10, 9.5, 1).status).toBe('warn')
    expect(feeBudgetCheck('pro', 10, 9.5, 1).status).toBe('ok')
  })

  it('alerts on funding against the position, by mode', () => {
    // long 10 SOL at $100, +0.01%/h: pays $0.10/h = $2.40/day on $100 margin = 2.4%/day
    const a = fundingAlert('protect', { marginUsd: 100, side: 'long', size: 10 }, 0.0001, 1, 100)
    expect(a?.dailyUsd).toBeCloseTo(2.4)
    expect(a?.alert).toBe(true)
    expect(fundingAlert('pro', { marginUsd: 100, side: 'long', size: 10 }, 0.0001, 1, 100)?.alert).toBe(true)
    expect(fundingAlert('protect', { marginUsd: 100, side: 'short', size: 10 }, 0.0001, 1, 100)?.alert).toBe(false)
    expect(fundingAlert('protect', { marginUsd: 100, side: 'long', size: 10 }, null, 1, 100)).toBeNull()
  })

  it('starts the month in India time', () => {
    // 2026-12-31 20:00 UTC is already 1 Jan 01:30 IST
    expect(istMonthStart(Date.UTC(2026, 11, 31, 20))).toBe(Date.UTC(2026, 11, 31, 18, 30))
  })
})
