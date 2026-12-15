import { describe, expect, it } from 'vitest'

import type { PriceAlert } from '../api-types'
import { evaluatePriceAlert } from './price-alerts'

const baseAlert = (overrides: Partial<PriceAlert> = {}): PriceAlert => ({
  cooldownMin: 15,
  createdAt: 1_700_000_000_000,
  direction: 'above',
  enabled: true,
  id: 'pa-1',
  kind: 'spot',
  lastFiredAt: null,
  lastPriceUsd: 100,
  mint: 'So11111111111111111111111111111111111111112',
  pct: null,
  repeat: false,
  symbol: 'SOL',
  targetPriceUsd: 110,
  windowMin: null,
  ...overrides,
})

describe('price-alerts rules (M1)', () => {
  const now = 1_700_000_600_000

  it('fires when price crosses above target and disables one-shot alert', () => {
    const res = evaluatePriceAlert(baseAlert({ lastPriceUsd: 108, targetPriceUsd: 110 }), 111, now - 5_000, [], now)
    expect(res.fired).toBe(true)
    expect(res.nextEnabled).toBe(false)
    expect(res.title).toContain('crossed above')
  })

  it('fires when price crosses below target', () => {
    const res = evaluatePriceAlert(
      baseAlert({ direction: 'below', lastPriceUsd: 95, targetPriceUsd: 90 }),
      89.5,
      now - 5_000,
      [],
      now,
    )
    expect(res.fired).toBe(true)
    expect(res.title).toContain('dropped below')
  })

  it('never fires immediately on creation (needs previous price on opposite side)', () => {
    // Already above target when created: lastPriceUsd = 115 >= 110 -> should not fire
    expect(evaluatePriceAlert(baseAlert({ lastPriceUsd: 115, targetPriceUsd: 110 }), 116, now, [], now).fired).toBe(
      false,
    )
    // Null lastPriceUsd seeds cleanly without firing
    const seeded = evaluatePriceAlert(baseAlert({ lastPriceUsd: null, targetPriceUsd: 110 }), 116, now, [], now)
    expect(seeded.fired).toBe(false)
    expect(seeded.nextLastPriceUsd).toBe(116)
  })

  it('ignores stale ticks older than 2 minutes', () => {
    const staleAt = now - 3 * 60_000
    const res = evaluatePriceAlert(baseAlert({ lastPriceUsd: 105, targetPriceUsd: 110 }), 115, staleAt, [], now)
    expect(res.fired).toBe(false)
    expect(res.nextLastPriceUsd).toBe(105)
  })

  it('respects cooldown for repeating alerts and stays enabled', () => {
    const alert = baseAlert({ cooldownMin: 15, lastFiredAt: now - 5 * 60_000, lastPriceUsd: 108, repeat: true })
    expect(evaluatePriceAlert(alert, 112, now, [], now).fired).toBe(false)

    const afterCooldown = baseAlert({
      cooldownMin: 15,
      lastFiredAt: now - 20 * 60_000,
      lastPriceUsd: 108,
      repeat: true,
    })
    const res = evaluatePriceAlert(afterCooldown, 112, now, [], now)
    expect(res.fired).toBe(true)
    expect(res.nextEnabled).toBe(true)
  })

  it('evaluates % move alerts over the configured window', () => {
    const alert = baseAlert({ direction: 'move_pct', pct: 5, targetPriceUsd: null, windowMin: 15 })
    const samples = [
      { at: now - 10 * 60_000, price: 100 },
      { at: now - 2 * 60_000, price: 103 },
    ]
    const res = evaluatePriceAlert(alert, 106, now, samples, now)
    expect(res.fired).toBe(true)
    expect(res.title).toContain('+6.0%')
  })
})
