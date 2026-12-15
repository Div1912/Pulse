import { describe, expect, it } from 'vitest'

import type { FeedCard } from '../api-types'
import { applyScreenerFilter, megafilterQuery, parseScreenerQuery } from './feed-filter'

const CARD = (over: Partial<FeedCard>): FeedCard => ({
  change1hPct: 2,
  context: '',
  imageUrl: null,
  label: 'safe',
  liquidityUsd: 100_000,
  mint: 'So11111111111111111111111111111111111111112',
  name: 'Token',
  poolAddress: 'pool',
  priceUsd: '1',
  reason: null,
  score: 80,
  seeker: false,
  symbol: 'TOK',
  ...over,
})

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

describe('R1 screener filter & sort', () => {
  const sample: FeedCard[] = [
    CARD({ change1hPct: 12, label: 'safe', liquidityUsd: 500_000, mint: 'm1', score: 92, symbol: 'A' }),
    CARD({ change1hPct: 45, label: 'danger', liquidityUsd: 25_000, mint: 'm2', score: 30, symbol: 'B' }),
    CARD({ change1hPct: -4, label: 'risky', liquidityUsd: 1_200_000, mint: 'm3', score: 70, symbol: 'C' }),
  ]

  it('filters by liquidity range, 1h change, and safety label', () => {
    const f = parseScreenerQuery({ minChange1hPct: '0', minLiqUsd: '50000', safety: 'safe' })
    const out = applyScreenerFilter(sample, f)
    expect(out.map((c) => c.symbol)).toEqual(['A'])
  })

  it('sorts by liquidity, 1h change, or score descending', () => {
    expect(applyScreenerFilter(sample, { sort: 'liquidity' }).map((c) => c.symbol)).toEqual(['C', 'A', 'B'])
    expect(applyScreenerFilter(sample, { sort: 'change1h' }).map((c) => c.symbol)).toEqual(['B', 'A', 'C'])
    expect(applyScreenerFilter(sample, { sort: 'score' }).map((c) => c.symbol)).toEqual(['A', 'C', 'B'])
  })
})
