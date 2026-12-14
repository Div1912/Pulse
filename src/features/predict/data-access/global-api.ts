import { api } from '@/shared/api/client'
import type { GlobalEvent, GlobalEventsResponse, GlobalFilter } from '@/shared/api/types'

export type GlobalCategory = 'crypto' | 'sports' | 'politics' | 'esports' | 'culture' | 'economics' | 'tech'

export function fetchGlobalEvents(input: { category?: GlobalCategory | null; filter?: GlobalFilter; q?: string }) {
  const query = new URLSearchParams()
  if (input.q && input.q.trim().length >= 2) query.set('q', input.q.trim())
  else {
    if (input.category) query.set('category', input.category)
    query.set('filter', input.filter ?? 'trending')
  }
  return api<GlobalEventsResponse>(`/predict/global/events?${query.toString()}`)
}

export const fetchGlobalEvent = (id: string) =>
  api<{ event: GlobalEvent; updatedAt: number }>(`/predict/global/events/${encodeURIComponent(id)}`)
