import type { FeedCard, ScreenerFilter } from '../api-types'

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

function parseFiniteNum(raw: string | undefined): number | null {
  if (raw === undefined || raw === '') return null
  const n = Number(raw)
  return Number.isFinite(n) ? n : null
}

/** Parses optional R1 screener query params from `GET /feed`. */
export function parseScreenerQuery(query: Record<string, string | undefined>): ScreenerFilter {
  const safetyRaw = query.safety
  const safety = safetyRaw === 'safe' || safetyRaw === 'safe_risky' || safetyRaw === 'all' ? safetyRaw : 'all'
  const sortRaw = query.sort
  const sort =
    sortRaw === 'liquidity' || sortRaw === 'change1h' || sortRaw === 'score' || sortRaw === 'default'
      ? sortRaw
      : 'default'
  return {
    maxLiquidityUsd: parseFiniteNum(query.maxLiqUsd),
    minChange1hPct: parseFiniteNum(query.minChange1hPct),
    minLiquidityUsd: parseFiniteNum(query.minLiqUsd),
    safety,
    sort,
  }
}

/** Pure R1 screener filter + sort over feed cards. */
export function applyScreenerFilter(cards: readonly FeedCard[], filter: ScreenerFilter): FeedCard[] {
  const filtered = cards.filter((card) => {
    if (filter.minLiquidityUsd !== null && filter.minLiquidityUsd !== undefined) {
      if (card.liquidityUsd === null || card.liquidityUsd < filter.minLiquidityUsd) return false
    }
    if (filter.maxLiquidityUsd !== null && filter.maxLiquidityUsd !== undefined) {
      if (card.liquidityUsd === null || card.liquidityUsd > filter.maxLiquidityUsd) return false
    }
    if (filter.minChange1hPct !== null && filter.minChange1hPct !== undefined) {
      if (card.change1hPct === null || card.change1hPct < filter.minChange1hPct) return false
    }
    if (filter.safety === 'safe' && card.label !== 'safe') return false
    if (filter.safety === 'safe_risky' && card.label !== 'safe' && card.label !== 'risky') return false
    return true
  })

  if (!filter.sort || filter.sort === 'default') return filtered

  return [...filtered].sort((a, b) => {
    if (filter.sort === 'liquidity') return (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1)
    if (filter.sort === 'change1h') return (b.change1hPct ?? -Infinity) - (a.change1hPct ?? -Infinity)
    if (filter.sort === 'score') return (b.score ?? -1) - (a.score ?? -1)
    return 0
  })
}
