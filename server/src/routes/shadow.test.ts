import { describe, expect, it, vi } from 'vitest'

const WALLET = 'W1111111111111111111111111111111111111111'
vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))
vi.mock('../services/shadow-store', () => ({
  shadowsOf: () => [
    {
      amountRaw: '100000000',
      arrivalPrice: 1,
      at: 1,
      decimals: 6,
      fallback: { tokens: 98, usd: 100 },
      id: 'a',
      inputMint: 'u',
      jupFeeBps: null,
      limit: 'not_filled',
      limitPrice: 0.997,
      mint: 'm',
      outputMint: 'm',
      payIn: 'usdc',
      pool: 'p',
      side: 'buy',
      signature: 'sig',
      split1: { tokens: 49.5, usd: 50 },
      split2: { tokens: 49.8, usd: 50 },
      symbol: 'TST',
      tokens: 99,
      usd: 100,
      wallet: WALLET,
    },
  ],
}))

const { shadow } = await import('./shadow')

describe('GET /shadow', () => {
  it('needs a signed-in wallet', async () => {
    expect((await shadow.request('/shadow')).status).toBe(401)
  })

  it('scores each trade and holds advice back until enough are in', async () => {
    const res = await shadow.request('/shadow', { headers: { authorization: 'Bearer ok' } })
    const body = (await res.json()) as {
      method: unknown
      reports: { best: string; done: boolean; savingUsd: number }[]
      scored: number
    }
    expect(body.scored).toBe(1)
    expect(body.method).toBeNull()
    expect(body.reports[0]?.done).toBe(true)
    expect(body.reports[0]?.best).toBe('split')
    expect(body.reports[0]?.savingUsd).toBeCloseTo(0.3)
  })
})
