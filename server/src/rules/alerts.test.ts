import { describe, expect, it } from 'vitest'

import { buildAlert, followedBuyAlert, inCooldown, priceDrop } from './alerts'

const MIN = 60_000
const now = 1_000_000_000
const s = (minsAgo: number, price: number) => ({ at: now - minsAgo * MIN, price })

describe('priceDrop', () => {
  it('fires at −15 % from the 30-min high and reports minutes since the high', () => {
    const result = priceDrop([s(20, 1), s(10, 0.9), s(0, 0.82)], now)
    expect(result?.minutes).toBe(20)
    expect(result?.pct).toBeCloseTo(-18, 6)
  })
  it('stays quiet for a smaller fall', () => {
    expect(priceDrop([s(20, 1), s(0, 0.9)], now)).toBeNull()
  })
  it('ignores highs older than 30 min and needs two samples', () => {
    expect(priceDrop([s(45, 1), s(0, 0.5)], now)).toBeNull()
    expect(priceDrop([s(0, 0.5)], now)).toBeNull()
  })
  it('does not fire when the high is the latest sample', () => {
    expect(priceDrop([s(10, 0.5), s(0, 1)], now)).toBeNull()
  })
})

describe('inCooldown', () => {
  it('blocks the same type within 30 min but not after', () => {
    expect(inCooldown([{ at: now - 10 * MIN, type: 'held_drop' }], 'held_drop', now)).toBe(true)
    expect(inCooldown([{ at: now - 31 * MIN, type: 'held_drop' }], 'held_drop', now)).toBe(false)
  })
  it('lets a different type through, and a combined alert blocks both', () => {
    expect(inCooldown([{ at: now - 5 * MIN, type: 'held_drop' }], 'liquidity_pull', now)).toBe(false)
    expect(inCooldown([{ at: now - 5 * MIN, type: 'held_drop_liquidity_pull' }], 'liquidity_pull', now)).toBe(true)
  })
})

describe('buildAlert', () => {
  const drop = { minutes: 20, pct: -18 }
  it('combines a drop and a pull into one alert', () => {
    expect(buildAlert({ drop, pullPct: -35, symbol: 'ORBIT', valueUsd: 40 })).toEqual({
      caption: 'Liquidity pulled 35% · you hold $40',
      title: '$ORBIT −18% in 20 min',
      type: 'held_drop_liquidity_pull',
    })
  })
  it('builds a drop-only and a pull-only alert, and nothing otherwise', () => {
    expect(buildAlert({ drop, pullPct: -5, symbol: 'ORBIT', valueUsd: 40 })?.type).toBe('held_drop')
    expect(buildAlert({ drop: null, pullPct: -31, symbol: 'ORBIT', valueUsd: 40 })?.type).toBe('liquidity_pull')
    expect(buildAlert({ drop: null, pullPct: null, symbol: 'ORBIT', valueUsd: 40 })).toBeNull()
  })
})

describe('followedBuyAlert', () => {
  it('words the alert with the late meter', () => {
    expect(followedBuyAlert({ amountUsd: 4200, latePct: 4.2, symbol: 'ZAP', wallet: 'orca.skr' })).toEqual({
      caption: '$4.2k · 4% above their entry',
      title: 'orca.skr bought $ZAP',
    })
    expect(followedBuyAlert({ amountUsd: 900, latePct: -7.6, symbol: 'ZAP', wallet: '7xQp…f3Lm' }).caption).toBe(
      '$900 · 8% below their entry',
    )
  })
  it('warns when the wallet has already sold more than half', () => {
    expect(
      followedBuyAlert({ amountUsd: 900, latePct: 3, soldPct: 64, symbol: 'ZAP', wallet: 'orca.skr' }).caption,
    ).toBe("$900 · 3% above their entry · ⚠ they've already sold 64%")
    expect(followedBuyAlert({ amountUsd: 900, latePct: 3, soldPct: 50, symbol: 'ZAP', wallet: 'a' }).caption).toBe(
      '$900 · 3% above their entry',
    )
  })
  it('has no meter when the entry price is unknown', () => {
    expect(followedBuyAlert({ amountUsd: 500, latePct: null, symbol: 'ZAP', wallet: 'a' }).caption).toBe(
      '$500 · Check the price before you buy',
    )
  })
  it('does not share a cooldown with drop alerts', () => {
    const earlier = [{ at: 1000, type: 'followed_buy' as const }]
    expect(inCooldown(earlier, 'held_drop', 2000)).toBe(false)
  })
})
