import { useQuery } from '@tanstack/react-query'

import { api, isBackendConfigured } from '@/shared/api/client'
import type { NewsResponse, NewsTab } from '@/shared/api/types'

/** Live crypto & Solana news headlines from the Pulse server RSS aggregator. */
export function useNews(tab: NewsTab) {
  return useQuery({
    enabled: isBackendConfigured,
    queryFn: () => api<NewsResponse>(`/news?tab=${encodeURIComponent(tab)}`),
    queryKey: ['news', tab],
    refetchInterval: 180_000,
    staleTime: 120_000,
  })
}
