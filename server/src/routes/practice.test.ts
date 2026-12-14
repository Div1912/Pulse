import { beforeEach, describe, expect, it, vi } from 'vitest'

const WALLET = 'W1111111111111111111111111111111111111111'
const MINT = 'M1111111111111111111111111111111111111111'

vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../services/solana-rpc', () => ({ mintDecimals: async () => 6 }))
vi.mock('../services/coingecko/rest', () => ({
  tokenPools: async () => ({
    value: {
      data: [{ attributes: { base_token_price_usd: '0.5', reserve_in_usd: '100000' } }],
      included: [{ attributes: { address: MINT, symbol: 'TST' } }],
    },
  }),
}))
const getOrder = vi.fn()
vi.mock('../services/jupiter', () => ({
  getOrder: (p: unknown) => getOrder(p),
  JupiterError: class extends Error {},
  USDC_MINT: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
}))
vi.mock('../services/practice-store', async () => {
  const { newBook } = await import('../rules/practice')
  let book = newBook(0)
  return {
    bookOf: () => book,
    resetBook: () => (book = newBook(0)),
    saveBook: (_w: string, b: typeof book) => (book = b),
  }
})

const SOL = {
  baseLotsDecimals: 2,
  fundingIntervalHours: 1,
  fundingPerInterval: 0.0001 as number | null,
  maintenancePct: 50,
  makerFee: 0.0001,
  markPrice: 100,
  maxLeverage: 20,
  symbol: 'SOL',
  takerFee: 0.0005,
  tickSize: 0.01,
}
const mark = { value: 100 }
vi.mock('../services/phoenix', () => ({
  perpMarket: async (s: string) => (s.toLowerCase() === 'sol' ? { ...SOL, markPrice: mark.value } : null),
  perpMarkets: async () => [{ ...SOL, markPrice: mark.value }],
}))

const { practice } = await import('./practice')

const post = (path: string, body: unknown, auth = 'Bearer ok') =>
  practice.request(path, {
    body: JSON.stringify(body),
    headers: { authorization: auth, 'content-type': 'application/json' },
    method: 'POST',
  })

describe('practice routes', () => {
  beforeEach(async () => {
    getOrder.mockReset()
    await post('/practice/reset', {})
  })

  it('needs sign-in', async () => {
    expect((await post('/practice/order', { amountUsd: 10, mint: MINT }, 'Bearer no')).status).toBe(401)
  })

  it('quotes a buy with Jupiter without a taker and fills it into the book', async () => {
    getOrder.mockResolvedValue({ outAmount: '20000000', requestId: 'j', transaction: null })
    const res = await post('/practice/order', { amountUsd: 10, mint: MINT, side: 'buy' })
    expect(res.status).toBe(200)
    const order = (await res.json()) as { requestId: string; receiveAmount: string; transaction: string }
    expect(getOrder.mock.calls[0]?.[0]).not.toHaveProperty('taker')
    expect(order.receiveAmount).toBe('20')
    expect(order.transaction).toBe('')

    const filled = await post('/practice/fill', { requestId: order.requestId })
    const body = (await filled.json()) as { book: { cashUsd: number; positions: { tokens: number }[] } }
    expect(body.book.cashUsd).toBe(990)
    expect(body.book.positions[0]?.tokens).toBe(20)
    // A quote fills once.
    expect((await post('/practice/fill', { requestId: order.requestId })).status).toBe(404)
  })

  it('stops a route far from the CoinGecko price', async () => {
    getOrder.mockResolvedValue({ outAmount: '10000000', requestId: 'j', transaction: null })
    const res = await post('/practice/order', { amountUsd: 10, mint: MINT, side: 'buy' })
    expect(res.status).toBe(422)
  })

  it('refuses a sell of a token the book does not hold', async () => {
    const res = await post('/practice/order', { mint: MINT, percent: 50, side: 'sell' })
    expect(res.status).toBe(409)
  })

  it('refuses a buy above practice cash', async () => {
    const res = await post('/practice/order', { amountUsd: 5000, mint: MINT, side: 'buy' })
    expect(res.status).toBe(409)
  })
})

describe('practice perps', () => {
  it('opens at the mark, then a stop-loss closes it on the next read', async () => {
    await post('/practice/reset', {})
    mark.value = 100
    const opened = await post('/practice/perps/open', {
      leverage: 2,
      marginUsd: 50,
      mode: 'protect',
      side: 'long',
      stopLoss: 95,
      symbol: 'SOL',
      takeProfit: 120,
    })
    expect(opened.status).toBe(200)
    const book = (await opened.json()) as { cashUsd: number; positions: { liquidation: number }[] }
    expect(book.cashUsd).toBeCloseTo(1000 - 50 - 0.05)
    expect(book.positions[0]?.liquidation).toBeCloseTo(75)

    mark.value = 94
    const read = await practice.request('/practice/perps', { headers: { authorization: 'Bearer ok' } })
    const after = (await read.json()) as {
      cashUsd: number
      closed: { reason: string; pnlUsd: number }[]
      positions: unknown[]
    }
    expect(after.positions).toHaveLength(0)
    expect(after.closed[0]?.reason).toBe('stop_loss')
    // Closed at the stop price (95): -5 on 1 SOL, less the closing fee.
    expect(after.closed[0]?.pnlUsd).toBeCloseTo(-5 - 95 * 0.0005)
  })

  it('charges funding for each settled hour from the margin', async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000, toFake: ['Date'] })
    await post('/practice/reset', {})
    mark.value = 100
    await post('/practice/perps/open', { leverage: 2, marginUsd: 50, mode: 'smart', side: 'long', symbol: 'SOL' })
    vi.setSystemTime(1_800_000_000_000 + 2.5 * 3_600_000)
    const res = await practice.request('/practice/perps', { headers: { authorization: 'Bearer ok' } })
    const book = (await res.json()) as {
      positions: { fundingGap: boolean; fundingUsd: number; marginUsd: number; pnlUsd: number }[]
    }
    // 1 SOL long, +0.01%/h at $100: $0.01 an hour, two whole hours.
    expect(book.positions[0]?.fundingUsd).toBeCloseTo(0.02)
    expect(book.positions[0]?.marginUsd).toBeCloseTo(49.98)
    expect(book.positions[0]?.pnlUsd).toBeCloseTo(-0.02)
    expect(book.positions[0]?.fundingGap).toBe(false)
    vi.useRealTimers()
  })

  it('sizes a Risk-first practice position from the planned loss and keeps the Protect rules', async () => {
    await post('/practice/reset', {})
    mark.value = 100
    const opened = await post('/practice/perps/open', {
      leverage: 20,
      marginUsd: 5,
      mode: 'protect',
      plannedLossUsd: 5,
      side: 'long',
      sizing: 'risk',
      stopLoss: 1,
      stopPct: 2,
      symbol: 'SOL',
      targetPct: 6,
    })
    expect(opened.status).toBe(200)
    const book = (await opened.json()) as {
      cashUsd: number
      positions: {
        leverage: number
        marginUsd: number
        size: number
        stopLoss: number | null
        takeProfit: number | null
      }[]
    }
    const p = book.positions[0]!
    expect(p.size).toBe(2.38)
    expect(p.stopLoss).toBe(98)
    expect(p.takeProfit).toBe(106)
    expect(p.leverage).toBeLessThanOrEqual(3)
    expect(book.cashUsd).toBeLessThan(1000 - p.marginUsd + 0.01)

    // Protect caps leverage at 3x, so a loss that needs more is refused rather than sized up.
    const tooBig = await post('/practice/perps/open', {
      mode: 'protect',
      plannedLossUsd: 100,
      side: 'long',
      sizing: 'risk',
      stopPct: 1,
      symbol: 'SOL',
    })
    expect(tooBig.status).toBe(422)
    expect((await post('/practice/perps/open', { sizing: 'risk', side: 'long', symbol: 'SOL' })).status).toBe(400)
  })

  it('refuses Protect-mode orders without a stop-loss', async () => {
    const res = await post('/practice/perps/open', { leverage: 2, marginUsd: 50, side: 'long', symbol: 'SOL' })
    expect(res.status).toBe(422)
  })
})
