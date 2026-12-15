import { Hono } from 'hono'
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  process.env.COINGECKO_API_KEY ??= 'test-key'
  process.env.JWT_SECRET ??= 'test-secret-must-be-long-enough-for-hs256'
})

const WALLET = '7xQp111111111111111111111111111111111111f3Lm'
const JUP_MINT = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../services/exit-store', () => ({
  exitsOf: () => [
    {
      basePriceUsd: 1,
      createdAt: '2026-12-15T10:00:00Z',
      mint: JUP_MINT,
      orderId: null,
      slPct: 15,
      slPriceUsd: 0.85,
      status: 'active',
      symbol: 'JUP',
      tpPct: 40,
      tpPriceUsd: 1.4,
      trailPct: null,
    },
  ],
}))
vi.mock('../services/jupiter-trigger', () => ({
  activeOrders: vi.fn(async () => ({
    orders: [
      {
        createdAt: '2026-12-15T11:00:00Z',
        expiresAt: 1_800_000_000_000,
        id: 'ext-limit-1',
        inputMint: USDC,
        orderState: 'active',
        orderType: 'single',
        outputMint: JUP_MINT,
        triggerPriceUsd: 0.92,
      },
    ],
  })),
}))
vi.mock('../services/phoenix', () => ({
  accountView: () => ({
    orders: [{ priceUsd: 145, side: 'long', size: 2, subaccountIndex: 1, symbol: 'SOL-PERP' }],
    registered: true,
  }),
  perpMarkets: vi.fn(async () => []),
  traderState: vi.fn(async () => ({})),
}))

const { orders } = await import('./orders')

describe('orders hub route (T4 + C2)', () => {
  const app = new Hono()
  app.route('/', orders)

  it('merges Pulse exits, external Jupiter Trigger orders, and Phoenix perp orders', async () => {
    const res = await app.request('/orders', {
      headers: { authorization: 'Bearer ok', 'x-jupiter-token': 'x'.repeat(28) },
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      orders: { id: string; kind: string; source: string; venue: string }[]
    }
    expect(body.orders).toHaveLength(3)
    expect(body.orders.find((o) => o.venue === 'pulse_alert')?.kind).toBe('tp_sl')
    expect(body.orders.find((o) => o.id === 'jup:ext-limit-1')).toMatchObject({
      kind: 'limit_buy',
      source: 'external',
      venue: 'jupiter',
    })
    expect(body.orders.find((o) => o.venue === 'phoenix')?.kind).toBe('perp_limit')
  })
})
