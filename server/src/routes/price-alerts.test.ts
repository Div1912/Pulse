import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const WALLET = '7xQp111111111111111111111111111111111111f3Lm'
const SOL_MINT = 'So11111111111111111111111111111111111111112'

vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../persist', () => ({
  readJson: () => {
    throw new Error('none')
  },
  writeJson: () => undefined,
}))
vi.mock('../services/coingecko/rest', () => ({
  tokenPools: vi.fn(async () => ({
    at: Date.now(),
    value: {
      data: [{ attributes: { base_token_price_usd: '120.5', reserve_in_usd: '1000000' } }],
      included: [{ attributes: { address: SOL_MINT, symbol: 'SOL' } }],
    },
  })),
}))

const { resetPriceAlertsStore } = await import('../services/price-alert-store')
const { priceAlerts } = await import('./price-alerts')

describe('price alert routes (M1)', () => {
  const app = new Hono()
  app.route('/', priceAlerts)

  beforeEach(() => {
    resetPriceAlertsStore()
  })

  it('creates, lists, updates, and deletes a spot price alert', async () => {
    const headers = { authorization: 'Bearer ok', 'content-type': 'application/json' }
    const created = await app.request('/alerts/price', {
      body: JSON.stringify({ direction: 'above', mint: SOL_MINT, repeat: false, targetPriceUsd: 150 }),
      headers,
      method: 'POST',
    })
    expect(created.status).toBe(201)
    const body = (await created.json()) as { alert: { id: string; lastPriceUsd: number; symbol: string } }
    expect(body.alert.symbol).toBe('SOL')
    expect(body.alert.lastPriceUsd).toBe(120.5)

    const patched = await app.request(`/alerts/price/${body.alert.id}`, {
      body: JSON.stringify({ enabled: false, targetPriceUsd: 155 }),
      headers,
      method: 'PATCH',
    })
    expect(patched.status).toBe(200)
    const pBody = (await patched.json()) as { alert: { enabled: boolean; targetPriceUsd: number } }
    expect(pBody.alert.enabled).toBe(false)
    expect(pBody.alert.targetPriceUsd).toBe(155)

    const del = await app.request(`/alerts/price/${body.alert.id}`, { headers, method: 'DELETE' })
    expect(del.status).toBe(200)
    const dBody = (await del.json()) as { alerts: unknown[] }
    expect(dBody.alerts).toHaveLength(0)
  })
})
