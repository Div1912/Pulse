import { describe, expect, it } from 'vitest'

import {
  entryDrifted,
  estimateFundingHoldCost,
  formatPerpBook,
  parseRiskRequest,
  type RiskContext,
  sizeRiskOrder,
  type RiskRequest,
} from './perp-risk'

const ctx: RiskContext = {
  baseLotsDecimals: 2,
  entry: 100,
  execution: 'market',
  freeCollateralUsd: 1_000,
  maintenancePct: 50,
  makerFee: 0.0001,
  mode: 'smart',
  side: 'long',
  takerFee: 0.0005,
  tickSize: 0.01,
  venueMaxLeverage: 20,
}
const req: RiskRequest = { maxMarginUsd: null, plannedLossUsd: 5, stopPct: 2, targetPct: 6 }

function ok(r: RiskRequest, c: Partial<RiskContext> = {}) {
  const res = sizeRiskOrder(r, { ...ctx, ...c })
  if (!res.ok) throw new Error(`${res.code}: ${res.message}`)
  return res.plan
}
function refused(r: RiskRequest, c: Partial<RiskContext> = {}) {
  const res = sizeRiskOrder(r, { ...ctx, ...c })
  if (res.ok) throw new Error('expected a refusal')
  return res
}

describe('sizeRiskOrder', () => {
  it('sizes the position so the stop loses the planned amount, fees included', () => {
    const p = ok(req)
    // loss per unit: $2 stop distance + $0.05 entry fee + $0.049 exit fee = $2.099 -> 2.38 units after rounding down
    expect(p.quantity).toBe(2.38)
    expect(p.stopLoss).toBe(98)
    expect(p.takeProfit).toBe(106)
    expect(p.notionalUsd).toBeCloseTo(238, 6)
    expect(p.entryFeeUsd).toBeCloseTo(0.12, 2)
    expect(p.exitFeeUsd).toBeCloseTo(0.12, 2)
    expect(p.lossAtStopUsd).toBeCloseTo(2.38 * 2.099, 2)
    expect(p.lossAtStopUsd).toBeLessThanOrEqual(5)
    expect(p.lossAtStopUsd).toBeGreaterThan(4.9)
  })

  it('reports gross and net reward:risk, with the net one lower', () => {
    const p = ok(req)
    expect(p.grossRR).toBe(3)
    // target gain: 2.38 * 6 = 14.28 - 0.119 entry fee - 0.1514 exit fee
    expect(p.profitAtTargetUsd).toBeCloseTo(14.28 - 0.119 - 2.38 * 106 * 0.0005, 2)
    expect(p.netRR!).toBeLessThan(3)
    expect(p.netRR!).toBeCloseTo(p.profitAtTargetUsd! / p.lossAtStopUsd, 1)
  })

  it('uses the lowest leverage that fits the free collateral, and never more margin than that', () => {
    const roomy = ok(req)
    expect(roomy.leverage).toBe(1)
    expect(roomy.marginUsd).toBeCloseTo(238, 2)
    const tight = ok(req, { freeCollateralUsd: 60 })
    expect(tight.leverage).toBeGreaterThan(3)
    expect(tight.marginUsd).toBeLessThanOrEqual(60 - tight.entryFeeUsd + 0.01)
    expect(tight.notionalUsd).toBeLessThanOrEqual(tight.marginUsd * tight.leverage + 0.01)
  })

  it('honours a margin limit the person sets', () => {
    const p = ok({ ...req, maxMarginUsd: 50 })
    expect(p.marginUsd).toBeLessThanOrEqual(50)
    expect(p.leverage).toBeGreaterThanOrEqual(4.8)
  })

  it('refuses when the needed leverage is above the mode cap, and says what would fit', () => {
    const r = refused({ ...req, plannedLossUsd: 20, stopPct: 1 }, { mode: 'protect', freeCollateralUsd: 200 })
    expect(r.code).toBe('needs_more_collateral')
    expect(r.message).toContain('Protect')
    expect(r.maxPlannedLossUsd).not.toBeNull()
    // that suggestion really fits
    const fits = ok(
      { ...req, plannedLossUsd: r.maxPlannedLossUsd!, stopPct: 1 },
      { mode: 'protect', freeCollateralUsd: 200 },
    )
    expect(fits.leverage).toBeLessThanOrEqual(3)
  })

  it('applies the venue cap even in Pro, which has no cap of its own', () => {
    const r = refused(
      { ...req, plannedLossUsd: 500, stopPct: 1 },
      { mode: 'pro', freeCollateralUsd: 100, venueMaxLeverage: 5 },
    )
    expect(r.code).toBe('needs_more_collateral')
  })

  it('refuses a stop-loss that liquidation would reach first', () => {
    // ~18x with a 5% stop: liquidation is only about 2.8% away, so it would fire before the stop
    const r = refused(
      { ...req, plannedLossUsd: 40, stopPct: 5 },
      { mode: 'pro', freeCollateralUsd: 45, venueMaxLeverage: 50 },
    )
    expect(r.code).toBe('stop_past_liquidation')
  })

  it('keeps a stop inside liquidation for a short position too', () => {
    const p = ok({ ...req, plannedLossUsd: 5 }, { side: 'short' })
    expect(p.stopLoss).toBe(102)
    expect(p.takeProfit).toBe(94)
    expect(p.liquidationPrice).toBeGreaterThan(p.stopLoss)
    expect(p.stopToLiquidationPct).toBeGreaterThan(0)
  })

  it('rounds the stop away from, and the target toward, the entry to the price step', () => {
    const p = ok({ ...req, stopPct: 2.013, targetPct: 6.017 }, { entry: 123.456, tickSize: 0.1 })
    expect(p.stopLoss).toBeLessThanOrEqual(123.456 * (1 - 0.02013) + 1e-9)
    expect(p.takeProfit!).toBeLessThanOrEqual(123.456 * (1 + 0.06017) + 1e-9)
    expect(Math.round(p.stopLoss * 10)).toBeCloseTo(p.stopLoss * 10, 6)
    const s = ok({ ...req, stopPct: 2.013, targetPct: 6.017 }, { entry: 123.456, tickSize: 0.1, side: 'short' })
    expect(s.stopLoss).toBeGreaterThanOrEqual(123.456 * (1 + 0.02013) - 1e-9)
    expect(s.takeProfit!).toBeGreaterThanOrEqual(123.456 * (1 - 0.06017) - 1e-9)
  })

  it('rounds the size down to the market’s step so the loss is never above the plan', () => {
    const coarse = ok(req, { baseLotsDecimals: 0, entry: 100, freeCollateralUsd: 100_000 })
    expect(Number.isInteger(coarse.quantity)).toBe(true)
    expect(coarse.lossAtStopUsd).toBeLessThanOrEqual(5)
  })

  it('charges the maker fee on entry for a resting limit order and the taker fee on the exit', () => {
    const m = ok(req)
    const l = ok(req, { execution: 'limit' })
    expect(l.entryFeeUsd).toBeLessThan(m.entryFeeUsd)
    expect(l.exitFeeUsd).toBeCloseTo(m.exitFeeUsd, 2)
  })

  it('works without a take-profit', () => {
    const p = ok({ ...req, targetPct: null })
    expect(p.takeProfit).toBeNull()
    expect(p.profitAtTargetUsd).toBeNull()
    expect(p.netRR).toBeNull()
  })

  it('refuses a target that fees would swallow', () => {
    expect(refused({ ...req, targetPct: 0.2 }, { takerFee: 0.002 }).code).toBe('target_too_close')
  })

  it('refuses when there is not enough free collateral, too small a position, or bad inputs', () => {
    expect(refused(req, { freeCollateralUsd: 3 }).code).toBe('low_free')
    expect(refused({ ...req, plannedLossUsd: 0.5, stopPct: 20 }).code).toBe('too_small')
    expect(refused({ ...req, plannedLossUsd: 0 }).code).toBe('bad_loss')
    expect(refused({ ...req, stopPct: 0.01 }).code).toBe('bad_stop')
    expect(refused({ ...req, stopPct: 80 }).code).toBe('bad_stop')
    expect(refused({ ...req, targetPct: 99 }, { side: 'short' }).code).toBe('bad_take_profit')
    expect(refused(req, { entry: 0 }).code).toBe('no_price')
  })

  it('works with unknown collateral, up to the margin cap', () => {
    const p = ok({ ...req, plannedLossUsd: 500 }, { freeCollateralUsd: null })
    expect(p.freeCollateralUsd).toBeNull()
    expect(p.marginUsd).toBeLessThanOrEqual(5_000)
  })
})

describe('parseRiskRequest', () => {
  it('reads a Risk-first body, ignores a margin-first one, and flags a broken one', () => {
    expect(parseRiskRequest({ plannedLossUsd: 5, sizing: 'risk', stopPct: 2, targetPct: 6 })).toEqual({
      maxMarginUsd: null,
      plannedLossUsd: 5,
      stopPct: 2,
      targetPct: 6,
    })
    expect(parseRiskRequest({ leverage: 2, marginUsd: 50 })).toBeNull()
    expect(parseRiskRequest(null)).toBeNull()
    expect(parseRiskRequest({ plannedLossUsd: 'x', sizing: 'risk', stopPct: 2 })).toBe('invalid')
    expect(parseRiskRequest({ plannedLossUsd: 5, sizing: 'risk' })).toBe('invalid')
  })
})

describe('entryDrifted', () => {
  it('lets a market order move up to a tenth of the stop distance, no further', () => {
    // 2% stop on $100 = $2 -> a $0.20 move is the limit
    expect(entryDrifted('market', 100, 100.19, 2)).toBe(false)
    expect(entryDrifted('market', 100, 99.81, 2)).toBe(false)
    expect(entryDrifted('market', 100, 100.25, 2)).toBe(true)
    expect(entryDrifted('market', 100, 99.7, 2)).toBe(true)
  })

  it('treats any change of a resting limit price as drift', () => {
    expect(entryDrifted('limit', 99.9, 99.9, 2)).toBe(false)
    expect(entryDrifted('limit', 99.9, 99.8, 2)).toBe(true)
  })

  it('treats unreadable prices as drift', () => {
    expect(entryDrifted('market', 0, 100, 2)).toBe(true)
    expect(entryDrifted('market', 100, Number.NaN, 2)).toBe(true)
  })
})

describe('estimateFundingHoldCost (T7)', () => {
  it('computes 8h and 24h pay estimate for long when funding is positive, and receive for short', () => {
    const longEst = estimateFundingHoldCost({
      fundingIntervalHours: 1,
      fundingPerInterval: 0.0001, // 0.01% per hour
      notionalUsd: 1000,
      side: 'long',
    })
    expect(longEst).toEqual({ cost24hUsd: 2.4, cost8hUsd: 0.8, direction: 'pay', rate24hPct: 0.24 })

    const shortEst = estimateFundingHoldCost({
      fundingIntervalHours: 1,
      fundingPerInterval: 0.0001,
      notionalUsd: 1000,
      side: 'short',
    })
    expect(shortEst).toEqual({ cost24hUsd: -2.4, cost8hUsd: -0.8, direction: 'receive', rate24hPct: 0.24 })
  })

  it('returns null when funding rate is missing or notional is zero', () => {
    expect(
      estimateFundingHoldCost({ fundingIntervalHours: 1, fundingPerInterval: null, notionalUsd: 500, side: 'long' }),
    ).toBeNull()
  })
})

describe('formatPerpBook (T6)', () => {
  it('computes cumulative depth, spread %, and marks stale books cleanly', () => {
    const now = 1_700_000_000_000
    const fresh = formatPerpBook(
      'SOL',
      {
        asks: [
          [100.1, 5],
          [100.2, 10],
        ],
        at: now - 500,
        bids: [
          [99.9, 4],
          [99.8, 6],
        ],
        mid: 100,
      },
      [{ at: now - 1000, price: 100, size: 2 }],
      now,
    )
    expect(fresh.stale).toBe(false)
    expect(fresh.spreadPct).toBeCloseTo(0.2, 4)
    expect(fresh.bids[1]?.cumSize).toBe(10)
    expect(fresh.asks[1]?.cumSize).toBe(15)

    const stale = formatPerpBook('SOL', { asks: [[100.1, 1]], at: now - 120_000, bids: [[99.9, 1]], mid: 100 }, [], now)
    expect(stale.stale).toBe(true)
    expect(stale.spreadPct).toBeNull()
  })
})
