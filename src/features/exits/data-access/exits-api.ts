import { api } from '@/shared/api/client'
import type { ExitsResponse } from '@/shared/api/types'

export const fetchExits = (token: string) => api<ExitsResponse>('/exits', { token })
export const putExit = (
  token: string,
  mint: string,
  body: {
    slPct: number | null
    slPriceUsd?: number | null
    tpPct: number | null
    tpPriceUsd?: number | null
    trailPct: number | null
  },
) => api<ExitsResponse>(`/exits/${mint}`, { body, method: 'PUT', token })
export const deleteExit = (token: string, mint: string) =>
  api<ExitsResponse>(`/exits/${mint}`, { method: 'DELETE', token })
