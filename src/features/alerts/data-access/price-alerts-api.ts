import { api } from '@/shared/api/client'
import type { PriceAlert, PriceAlertDirection, PriceAlertsResponse } from '@/shared/api/types'

export const fetchPriceAlerts = (token: string) => api<PriceAlertsResponse>('/alerts/price', { token })

export const createPriceAlert = (
  token: string,
  body: {
    cooldownMin?: number
    currentPriceUsd?: number
    direction: PriceAlertDirection
    kind?: 'spot' | 'perp'
    mint?: string | null
    pct?: number
    repeat?: boolean
    symbol: string
    targetPriceUsd?: number
    windowMin?: number
  },
) => api<{ alert: PriceAlert; alerts: PriceAlertsResponse['alerts'] }>('/alerts/price', { body, method: 'POST', token })

export const patchPriceAlert = (
  token: string,
  id: string,
  body: { enabled?: boolean; repeat?: boolean; targetPriceUsd?: number },
) =>
  api<{ alert: PriceAlert; alerts: PriceAlertsResponse['alerts'] }>(`/alerts/price/${encodeURIComponent(id)}`, {
    body,
    method: 'PATCH',
    token,
  })

export const removePriceAlert = (token: string, id: string) =>
  api<PriceAlertsResponse>(`/alerts/price/${encodeURIComponent(id)}`, { method: 'DELETE', token })
