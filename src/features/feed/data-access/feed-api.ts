import { api } from '@/shared/api/client'
import type { FeedResponse, FeedTab } from '@/shared/api/types'

export const fetchFeed = (tab: FeedTab) => api<FeedResponse>(`/feed?tab=${tab}`)

export const searchTokens = (q: string) => api<FeedResponse>(`/search?q=${encodeURIComponent(q)}`)
