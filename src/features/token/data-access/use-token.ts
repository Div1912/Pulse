import { useQuery } from '@tanstack/react-query'

import { fetchChart, fetchToken } from '@/features/token/data-access/token-api'
import type { ChartRange } from '@/shared/api/types'

/** Token stale time is 15 s (ARCHITECTURE §4). */
export function useToken(mint: string) {
  return useQuery({
    queryFn: () => fetchToken(mint),
    queryKey: ['token', mint],
    refetchInterval: 15_000,
    retry: 1,
    staleTime: 15_000,
  })
}

export function useChart(mint: string, range: ChartRange) {
  return useQuery({
    queryFn: () => fetchChart(mint, range),
    queryKey: ['chart', mint, range],
    refetchInterval: 30_000,
    retry: 1,
    staleTime: 30_000,
  })
}
