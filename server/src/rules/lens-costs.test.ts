import { describe, expect, it } from 'vitest'

import { buyCostRate, sellCostRate } from './lens-costs'

describe('quote-derived cost rates', () => {
  it('reads a buy cost from the price actually paid versus the market price', () => {
    // $100 buys 0.4 tokens: $250 paid per token against a $248.50 market price
    expect(buyCostRate(100, 0.4, 248.5)).toBeCloseTo(250 / 248.5 - 1, 8)
  })

  it('reads a sell cost from the USD received versus the market value', () => {
    expect(sellCostRate(2, 490, 250)).toBeCloseTo(1 - 490 / 500, 8)
  })

  it('never reports a negative cost (a quote better than the mid is not a rebate)', () => {
    expect(buyCostRate(100, 0.41, 248.5)).toBe(0)
    expect(sellCostRate(2, 510, 250)).toBe(0)
  })
})
