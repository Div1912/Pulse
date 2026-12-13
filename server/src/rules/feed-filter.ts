/**
 * The feed's CoinGecko megafilter queries (plan §06: filter the feed by liquidity, age, holders and trust score).
 * The filter only drops dust; the safety label still judges every token that passes, so Danger tokens can still show.
 */
export const FEED_FILTER = {
  /** Trending: pools with at least this much liquidity and this many holders. */
  trending: { holderCountMin: 100, reserveUsdMin: 10_000 },
  /** New: created in the last 24 h, with some liquidity and holders already. */
  new: { holderCountMin: 25, maxAgeHours: 24, reserveUsdMin: 5_000 },
} as const

export function megafilterQuery(tab: 'trending' | 'new'): string {
  const params = new URLSearchParams({ include: 'base_token', networks: 'solana', page: '1' })
  if (tab === 'trending') {
    params.set('sort', 'h1_trending')
    params.set('reserve_in_usd_min', String(FEED_FILTER.trending.reserveUsdMin))
    params.set('holder_count_min', String(FEED_FILTER.trending.holderCountMin))
  } else {
    params.set('sort', 'pool_created_at_desc')
    params.set('pool_created_hour_max', String(FEED_FILTER.new.maxAgeHours))
    params.set('reserve_in_usd_min', String(FEED_FILTER.new.reserveUsdMin))
    params.set('holder_count_min', String(FEED_FILTER.new.holderCountMin))
  }
  return `/onchain/pools/megafilter?${params.toString()}`
}
