import { useQuery } from '@tanstack/react-query'

import { fetchFeed } from '@/features/feed/data-access/feed-api'
import type { FeedTab } from '@/shared/api/types'

/** Feed stale time is 15 s (ARCHITECTURE §4). Refetches quietly while the screen is open. */
export function useFeed(tab: FeedTab) {
  return useQuery({
    enabled: tab !== 'watchlist',
    queryFn: () => fetchFeed(tab),
    queryKey: ['feed', tab],
    refetchInterval: 15_000,
    retry: 1,
    staleTime: 15_000,
  })
}
