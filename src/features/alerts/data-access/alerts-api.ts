import { api } from '@/shared/api/client'
import type { AlertsResponse } from '@/shared/api/types'

export const fetchAlerts = (token: string) => api<AlertsResponse>('/alerts', { token })
export const enableAlerts = (token: string, pushToken: string | null) =>
  api<AlertsResponse>('/alerts/enable', { body: { pushToken }, method: 'POST', token })
export const markAllRead = (token: string) => api<AlertsResponse>('/alerts/read-all', { method: 'POST', token })
export const patchAlertPrefs = (
  token: string,
  prefs: { drop?: boolean; followed?: boolean; pull?: boolean; summary?: boolean },
) => api<AlertsResponse>('/alerts/prefs', { body: prefs, method: 'PATCH', token })
