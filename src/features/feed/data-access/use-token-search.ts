import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'

import { searchTokens } from '@/features/feed/data-access/feed-api'
import { rankElasticResults } from '@/features/feed/util/elastic-search'
import type { FeedCard, FeedResponse } from '@/shared/api/types'

/**
 * Binance-grade instant elastic token search:
 * - Zero-latency local fuzzy matching across all cached Solana feeds from 1 character onward.
 * - Fast 180ms debounced backend search (CoinGecko + direct Solana mint lookup) merged & re-ranked cleanly.
 */
export function useTokenSearch(input: string, extraCards?: readonly FeedCard[]) {
  const queryClient = useQueryClient()
  const [debounced, setDebounced] = useState('')
  const q = input.trim()

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q), 180)
    return () => clearTimeout(t)
  }, [q])

  const active = q.length >= 1
  const remoteEligible = q.length >= 2

  // Instant 0ms local matches across all cached Solana feed tabs (top, trending, defi, memes, staking, stables).
  const localCards = useMemo(() => {
    if (!active) return [] as FeedCard[]
    const cachedFeeds = queryClient.getQueriesData<FeedResponse>({ queryKey: ['feed'] })
    const pool: FeedCard[] = extraCards ? [...extraCards] : []
    for (const [, data] of cachedFeeds) {
      if (data?.cards?.length) pool.push(...data.cards)
    }
    return rankElasticResults(pool, q, 14)
  }, [active, extraCards, q, queryClient])

  const query = useQuery({
    enabled: remoteEligible && debounced === q,
    queryFn: () => searchTokens(q),
    queryKey: ['token-search', q.toLowerCase()],
    retry: 1,
    staleTime: 30_000,
  })

  // Merge instant local elastic hits + live server hits, keeping exact/canonical tokens ranked first.
  const cards = useMemo(() => {
    if (!active) return []
    const remote = query.data?.cards ?? []
    if (remote.length === 0) return localCards
    const ranked = rankElasticResults([...localCards, ...remote], q, 16)
    // Always preserve server results for pasted mint addresses or obscure tokens whose name didn't locally score.
    const seen = new Set(ranked.map((c) => c.mint))
    const tail = remote.filter((c) => !seen.has(c.mint))
    return [...ranked, ...tail].slice(0, 18)
  }, [active, localCards, q, query.data?.cards])

  return {
    active,
    cards,
    fetchingRemote: remoteEligible && (debounced !== q || query.isFetching),
    query,
    waiting: remoteEligible && cards.length === 0 && (debounced !== q || query.isFetching),
  }
}
