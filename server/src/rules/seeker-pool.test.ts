import { describe, expect, it, vi } from 'vitest'

vi.mock('../services/coingecko/rest', () => ({}))
vi.mock('../services/phoenix', () => ({}))

import type { PoolsResponse } from '../services/coingecko/rest'

const pool = (id: string, base: string, reserve: string) => ({
  attributes: { address: id, reserve_in_usd: reserve },
  id,
  relationships: { base_token: { data: { id: base } } },
})

describe('seekerPool', async () => {
  const { SKR_MINT, seekerPool } = await import('../routes/market')
  const skrToken = { attributes: { address: SKR_MINT }, id: 'solana_SKR', type: 'token' }
  const usdc = { attributes: { address: 'USDC' }, id: 'solana_USDC', type: 'token' }

  it('picks the most liquid pool where SKR is the base token', () => {
    const res = {
      data: [pool('a', 'solana_SKR', '1000'), pool('b', 'solana_USDC', '9000000'), pool('c', 'solana_SKR', '50000')],
      included: [skrToken, usdc],
    } as unknown as PoolsResponse
    const one = seekerPool(res)
    expect(one?.data.map((p) => p.attributes.address)).toEqual(['c'])
    expect(one?.included).toEqual([skrToken])
  })

  it('returns null when CoinGecko has no SKR pool', () => {
    expect(seekerPool({ data: [], included: [usdc] } as unknown as PoolsResponse)).toBeNull()
  })
})
