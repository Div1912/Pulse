import { beforeEach, describe, expect, it, vi } from 'vitest'

const getOrder = vi.fn()
vi.mock('./jupiter', () => ({ USDC_MINT: 'USDC', getOrder: (...args: unknown[]) => getOrder(...args) }))
vi.mock('./solana-rpc', () => ({ mintDecimals: async () => 9 }))

import { quoteSpotCosts } from './lens-costs'

describe('quoteSpotCosts', () => {
  beforeEach(() => {
    getOrder.mockReset()
  })

  it('derives entry and exit rates from a buy and a sell quote, without adding any fixed fee', async () => {
    getOrder.mockImplementation(
      async (p: { inputMint: string; amount: string }) =>
        p.inputMint === 'USDC'
          ? { outAmount: String(Math.round((Number(p.amount) / 1e6 / 101) * 1e9)) } // pays $101 per $100 mid
          : { outAmount: String(Math.round((Number(p.amount) / 1e9) * 98.5 * 1e6)) }, // sells at $98.50 per $100 mid
    )
    const rates = await quoteSpotCosts('MINT-A', 100, 1_000)
    expect(rates!.entryRate).toBeCloseTo(0.01, 4)
    expect(rates!.exitRate).toBeCloseTo(0.015, 4)
    const sent = getOrder.mock.calls.map((call) => call[0] as { amount: string; inputMint: string; taker?: string })
    const buy = sent.find((x) => x.inputMint === 'USDC')!
    const sell = sent.find((x) => x.inputMint === 'MINT-A')!
    expect(buy.amount).toBe('1000000000') // $1,000 in USDC base units
    expect(sell.amount).toBe('10000000000') // 10 tokens at 9 decimals (= $1,000 at $100)
    expect(buy.taker).toBeUndefined() // a quote only, nothing is built or signed
  })

  it('returns null, not an assumed rate, when a quote fails or comes back empty', async () => {
    getOrder.mockRejectedValue(new Error('down'))
    expect(await quoteSpotCosts('MINT-B', 100, 500)).toBeNull()
    getOrder.mockReset()
    getOrder.mockResolvedValue({ outAmount: '0' })
    expect(await quoteSpotCosts('MINT-C', 100, 500)).toBeNull()
  })

  it('reuses a fresh quote for the same market and size bucket', async () => {
    getOrder.mockResolvedValue({ outAmount: '1000000000' })
    await quoteSpotCosts('MINT-D', 100, 2_000)
    const calls = getOrder.mock.calls.length
    await quoteSpotCosts('MINT-D', 100, 2_000.2)
    expect(getOrder.mock.calls.length).toBe(calls)
  })
})
