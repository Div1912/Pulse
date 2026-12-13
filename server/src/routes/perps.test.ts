import { describe, expect, it, vi } from 'vitest'

const WALLET = 'W1111111111111111111111111111111111111111'
vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../services/jupiter-build', () => ({ waitForConfirmation: async () => true }))
vi.mock('../services/jupiter', () => ({ USDC_MINT: 'usdc' }))
vi.mock('../services/solana-rpc', () => ({ tokenBalanceRaw: async () => 100_000_000n }))
vi.mock('../services/trade-store', () => ({ tradesOf: () => [] }))
vi.mock('../services/user-store', () => ({ findUser: () => null }))
vi.mock('../services/transfer-build', () => ({ sendSigned: async () => 'sig' }))
const logged: unknown[] = []
vi.mock('../services/perp-store', () => ({ logPerp: (e: unknown) => logged.push(e) }))

const SOL = { markPrice: 100, maxLeverage: 20, symbol: 'SOL', takerFee: 0.0005 }
const state = { free: 200 as number | null, registered: true }
const buildOpen = vi.fn(async (_args: unknown) => ({ liquidationPrice: 60, transaction: 'tx' }))
vi.mock('../services/phoenix', () => ({
  accountView: () => ({ freeUsd: state.free, positions: [], registered: state.registered }),
  buildClose: async () => 'tx',
  buildDeposit: async () => 'tx',
  buildOpen: (a: unknown) => buildOpen(a),
  buildRegister: async () => 'tx',
  buildWithdraw: async () => 'tx',
  perpMarket: async (s: string) => (s === 'SOL' ? SOL : null),
  perpMarkets: async () => [SOL],
  PhoenixInputError: class extends Error {},
  sendRegister: async () => 'sig',
  traderState: async () => ({}),
}))

const { perps } = await import('./perps')

const post = (path: string, body: unknown) =>
  perps.request(path, {
    body: JSON.stringify(body),
    headers: { authorization: 'Bearer ok', 'content-type': 'application/json' },
    method: 'POST',
  })

const order = {
  leverage: 2,
  marginUsd: 50,
  mode: 'protect',
  side: 'long',
  stopLoss: 90,
  symbol: 'SOL',
  takeProfit: 120,
}

describe('perps routes', () => {
  it('summarises a valid order before signing', async () => {
    const res = await post('/perps/open/build', order)
    expect(res.status).toBe(200)
    const q = (await res.json()) as { liquidationPrice: number; notionalUsd: number; secondConfirm: boolean }
    expect(q.notionalUsd).toBe(100)
    expect(q.liquidationPrice).toBe(60)
    expect(q.secondConfirm).toBe(false)
  })

  it('refuses a stop past liquidation, low collateral and no account', async () => {
    buildOpen.mockResolvedValueOnce({ liquidationPrice: 95, transaction: 'tx' })
    expect((await post('/perps/open/build', order)).status).toBe(422)
    state.free = 10
    expect((await post('/perps/open/build', order)).status).toBe(409)
    state.free = 200
    state.registered = false
    expect((await post('/perps/open/build', order)).status).toBe(409)
    state.registered = true
  })

  it('asks twice above 5x and logs confirmed transactions', async () => {
    const q = (await (await post('/perps/open/build', { ...order, leverage: 8, mode: 'smart' })).json()) as {
      requestId: string
      secondConfirm: boolean
    }
    expect(q.secondConfirm).toBe(true)
    const sent = await post('/perps/submit', { requestId: q.requestId, signedTransaction: 'signed' })
    expect(((await sent.json()) as { status: string }).status).toBe('success')
    expect(logged).toHaveLength(1)
    expect((await post('/perps/submit', { requestId: q.requestId, signedTransaction: 'signed' })).status).toBe(410)
  })

  it('checks the wallet before a deposit', async () => {
    expect((await post('/perps/deposit/build', { amountUsd: 500 })).status).toBe(409)
    expect((await post('/perps/deposit/build', { amountUsd: 50 })).status).toBe(200)
  })
})
