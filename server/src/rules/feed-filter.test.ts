import { describe, expect, it } from 'vitest'

import { megafilterQuery } from './feed-filter'

describe('megafilterQuery', () => {
  it('trending: Solana, 1 h trending, liquidity and holders floor', () => {
    const q = new URL(`https://x${megafilterQuery('trending')}`)
    expect(q.pathname).toBe('/onchain/pools/megafilter')
    expect(Object.fromEntries(q.searchParams)).toEqual({
      holder_count_min: '100',
      include: 'base_token',
      networks: 'solana',
      page: '1',
      reserve_in_usd_min: '10000',
      sort: 'h1_trending',
    })
  })
  it('new: newest first, at most 24 h old', () => {
    const q = new URL(`https://x${megafilterQuery('new')}`).searchParams
    expect(q.get('sort')).toBe('pool_created_at_desc')
    expect(q.get('pool_created_hour_max')).toBe('24')
    expect(q.get('reserve_in_usd_min')).toBe('5000')
  })
})
