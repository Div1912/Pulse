import { api } from '@/shared/api/client'
import type { ChartRange, ChartResponse, TokenDetail } from '@/shared/api/types'

export const fetchToken = (mint: string) => api<TokenDetail>(`/tokens/${mint}`)
export const fetchChart = (mint: string, range: ChartRange) => api<ChartResponse>(`/tokens/${mint}/ohlcv?tf=${range}`)
