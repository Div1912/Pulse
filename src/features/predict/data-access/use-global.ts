import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { fetchGlobalEvent, fetchGlobalEvents, type GlobalCategory } from '@/features/predict/data-access/global-api'
import { ApiError } from '@/shared/api/client'
import type { GlobalFilter } from '@/shared/api/types'

/** Region blocks and a server without the key are answers, not glitches: do not keep retrying them. */
const retry = (count: number, error: unknown) =>
  !(error instanceof ApiError && (error.status === 451 || error.status === 503 || error.status === 400)) && count < 2

export function useGlobalEvents(input: { category: GlobalCategory | null; filter: GlobalFilter; q: string }) {
  return useQuery({
    placeholderData: keepPreviousData,
    queryFn: () => fetchGlobalEvents(input),
    queryKey: ['predict-global', input.category, input.filter, input.q.trim()],
    refetchInterval: 30_000,
    retry,
    staleTime: 15_000,
  })
}

export function useGlobalEvent(id: string) {
  return useQuery({
    queryFn: () => fetchGlobalEvent(id),
    queryKey: ['predict-global-event', id],
    refetchInterval: 10_000,
    retry,
    staleTime: 5_000,
  })
}
