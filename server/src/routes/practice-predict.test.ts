import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const market = {
    closeTime: Date.now() + 3_600_000,
    id: 'M',
    noBuy: 0.4,
    noSell: 0.38,
    result: null as 'yes' | 'no' | null,
    status: 'open' as 'open' | 'closed' | 'cancelled',
    title: 'India to win',
    yesBuy: 0.6,
    yesSell: 0.58,
  }
  const books = new Map<string, unknown>()
  class PredictionError extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message)
    }
  }
  return { books, market, PredictionError }
})

vi.mock('./auth', () => ({ walletFromRequest: async (a?: string) => (a === 'Bearer w' ? 'W' : null) }))
vi.mock('../services/practice-store', async () => {
  const { newBook } = await import('../rules/practice')
  return {
    bookOf: (w: string) => h.books.get(w) ?? newBook(0),
    saveBook: (w: string, b: unknown) => h.books.set(w, b),
  }
})
vi.mock('../services/prediction/jupiter-prediction', () => ({
  getGlobalEvent: async (id: string) =>
    id === 'E' ? { id: 'E', markets: [h.market], title: 'India vs Australia' } : null,
  PredictionError: h.PredictionError,
}))

const { practicePredict } = await import('./practice-predict')
const call = (method: string, path: string, body?: unknown) =>
  practicePredict.request(path, {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { authorization: 'Bearer w', 'content-type': 'application/json' },
    method,
  })

describe('practice predict routes', () => {
  it('needs sign-in', async () => {
    expect((await practicePredict.request('/practice/predict')).status).toBe(401)
  })

  it('buys at the live price, values at the sell price, cashes out, and settles', async () => {
    const bought = await (
      await call('POST', '/practice/predict/buy', { amountUsd: 12, eventId: 'E', marketId: 'M', side: 'yes' })
    ).json()
    expect(bought.cashUsd).toBe(988)
    expect(bought.positions[0]).toMatchObject({ contracts: 20, markPrice: 0.58, maxPayoutUsd: 20, valueUsd: 11.6 })

    expect(
      (await call('POST', '/practice/predict/buy', { amountUsd: 12, eventId: 'X', marketId: 'M', side: 'yes' })).status,
    ).toBe(404)
    expect(
      (await call('POST', '/practice/predict/buy', { amountUsd: 2, eventId: 'E', marketId: 'M', side: 'no' })).status,
    ).toBe(422)

    const sold = await (await call('POST', '/practice/predict/sell', { id: bought.positions[0].id })).json()
    expect(sold.positions).toHaveLength(0)
    expect(sold.cashUsd).toBeCloseTo(999.6, 2)

    await call('POST', '/practice/predict/buy', { amountUsd: 10, eventId: 'E', marketId: 'M', side: 'no' })
    h.market.status = 'closed'
    h.market.result = 'no'
    const settled = await (await call('GET', '/practice/predict')).json()
    expect(settled.positions).toHaveLength(0)
    expect(settled.closes[0]).toMatchObject({ proceedsUsd: 25, reason: 'won' })
    expect(
      (await call('POST', '/practice/predict/buy', { amountUsd: 10, eventId: 'E', marketId: 'M', side: 'no' })).status,
    ).toBe(409)
  })
})
