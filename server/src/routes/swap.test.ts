import { describe, expect, it, vi, beforeEach } from 'vitest'

const TAKER = 'ABuQmL1111111111111111111111111111111111111'
const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const WSOL = 'So11111111111111111111111111111111111111112'

const solPriceUsd = vi.fn()
const tokenPools = vi.fn()
const getOrder = vi.fn()
const mintDecimals = vi.fn()
const solBalanceLamports = vi.fn()
const tokenBalanceRaw = vi.fn()
const buildFastSell = vi.fn()

vi.mock('../services/coingecko/rest', () => ({ solPriceUsd, tokenPools }))
vi.mock('../services/jupiter', () => ({
  getOrder,
  JupiterError: class extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message)
    }
  },
  USDC_MINT: USDC,
  execute: vi.fn(),
}))
vi.mock('../services/jupiter-build', () => ({ buildFastSell, submitSigned: vi.fn(), waitForConfirmation: vi.fn() }))
vi.mock('../services/solana-rpc', () => ({ mintDecimals, solBalanceLamports, tokenBalanceRaw }))
vi.mock('../services/trade-store', () => ({ logTrade: vi.fn(), tradesOf: () => [] }))
vi.mock('../services/user-store', () => ({ findUser: () => null }))
vi.mock('../services/shadow-engine', () => ({ startShadow: vi.fn() }))

const { swap } = await import('./swap')

function poolReply(mint: string, symbol: string, priceUsd: number) {
  return {
    value: {
      data: [
        {
          attributes: { address: `pool-${symbol}`, base_token_price_usd: String(priceUsd), reserve_in_usd: '1000000' },
        },
      ],
      included: [{ attributes: { address: mint, symbol } }],
    },
  }
}

describe('POST /swap/token-order', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    solPriceUsd.mockResolvedValue({ value: { solana: { usd: 100 } } })
    tokenPools.mockImplementation(async (mint: string) => {
      if (mint === BONK) return poolReply(BONK, 'BONK', 0.00002)
      if (mint === JUP) return poolReply(JUP, 'JUP', 1)
      return poolReply(mint, 'TOKEN', 1)
    })
    mintDecimals.mockImplementation(async (mint: string) => (mint === BONK ? 5 : 6))
  })

  it('rejects identical input and output mints', async () => {
    const res = await swap.request('/swap/token-order', {
      body: JSON.stringify({ amountUsd: 10, inputMint: USDC, outputMint: USDC, taker: TAKER }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(res.status).toBe(400)
  })

  it('quotes a token-to-token swap from held BONK to JUP using amountUsd', async () => {
    // 1,000,000 BONK ($20) held -> swap $10 (500,000 BONK = 50_000_000_000 raw at 5 decimals) -> 10 JUP
    tokenBalanceRaw.mockResolvedValue(100_000_000_000n)
    getOrder.mockResolvedValue({
      feeBps: 0,
      outAmount: '10000000',
      requestId: 'req-tok-1',
      router: 'Jupiter',
      transaction: 'txBase64',
    })

    const res = await swap.request('/swap/token-order', {
      body: JSON.stringify({ amountUsd: 10, inputMint: BONK, outputMint: JUP, taker: TAKER }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, unknown>
    expect(getOrder).toHaveBeenCalledWith({
      amount: '50000000000',
      inputMint: BONK,
      outputMint: JUP,
      taker: TAKER,
    })
    expect(body).toMatchObject({
      amountUsd: 10,
      mint: JUP,
      payAmount: '500000',
      payMint: BONK,
      paySymbol: 'BONK',
      receiveAmount: '10',
      receiveSymbol: 'JUP',
      requestId: 'req-tok-1',
      side: 'buy',
    })
  })

  it('reserves 0.01 SOL fee and rejects low SOL balance on percent/amount swaps', async () => {
    solBalanceLamports.mockResolvedValue(5_000_000n) // 0.005 SOL < 0.01 SOL reserve
    const res = await swap.request('/swap/token-order', {
      body: JSON.stringify({ inputMint: WSOL, outputMint: USDC, percent: 100, taker: TAKER }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(res.status).toBe(409)
  })

  it('quotes 100% spendable SOL to USDC while keeping the 0.01 SOL fee reserve', async () => {
    // 1.01 SOL held -> 1.00 SOL spendable ($100) -> 100 USDC
    solBalanceLamports.mockResolvedValue(1_010_000_000n)
    getOrder.mockResolvedValue({
      outAmount: '100000000',
      requestId: 'req-sol-usdc',
      router: 'Jupiter',
      transaction: 'txSolUsdc',
    })

    const res = await swap.request('/swap/token-order', {
      body: JSON.stringify({ inputMint: WSOL, outputMint: USDC, percent: 100, taker: TAKER }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    })
    expect(res.status).toBe(200)
    const body = (await res.json()) as Record<string, unknown>
    expect(getOrder).toHaveBeenCalledWith({
      amount: '1000000000',
      inputMint: WSOL,
      outputMint: USDC,
      taker: TAKER,
    })
    expect(body).toMatchObject({
      amountUsd: 100,
      payAmount: '1',
      paySymbol: 'SOL',
      receiveAmount: '100',
      receiveSymbol: 'USDC',
      sellAmount: '1',
      side: 'sell',
    })
  })
})
