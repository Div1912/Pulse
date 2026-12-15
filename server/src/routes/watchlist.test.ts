import { Hono } from 'hono'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const WALLET = '7xQp111111111111111111111111111111111111f3Lm'
const SOL = 'So11111111111111111111111111111111111111112'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'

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
  multiTokens: vi.fn(async () => new Map([[SOL, { name: 'Solana', priceUsd: 140.2, symbol: 'SOL' }]])),
  tokenPools: vi.fn(async () => ({ at: Date.now(), value: { data: [], included: [] } })),
}))

const { mergeMints, resetWatchlistStore } = await import('../services/watchlist-store')
const { watchlist } = await import('./watchlist')

describe('watchlist routes & store (M2)', () => {
  const app = new Hono()
  app.route('/', watchlist)

  beforeEach(() => {
    resetWatchlistStore()
  })

  it('adds, removes, and union-merges mints cleanly', async () => {
    const headers = { authorization: 'Bearer ok', 'content-type': 'application/json' }
    const put1 = await app.request('/watchlist', {
      body: JSON.stringify({ mints: [SOL, 'not-a-mint'] }),
      headers,
      method: 'PUT',
    })
    expect(put1.status).toBe(200)
    expect(((await put1.json()) as { mints: string[] }).mints).toEqual([SOL])

    const put2 = await app.request('/watchlist', {
      body: JSON.stringify({ merge: true, mints: [JUP, SOL] }),
      headers,
      method: 'PUT',
    })
    expect(((await put2.json()) as { mints: string[] }).mints).toEqual([SOL, JUP])

    const cardsRes = await app.request(`/watchlist/cards?mints=${SOL}`)
    expect(cardsRes.status).toBe(200)
    const body = (await cardsRes.json()) as { cards: { mint: string; symbol: string }[] }
    expect(body.cards[0]?.symbol).toBe('SOL')

    expect(mergeMints([SOL], [JUP, SOL])).toEqual([SOL, JUP])
  })
})
