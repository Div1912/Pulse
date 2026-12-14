import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import {
  enableAlerts,
  fetchAlerts,
  markAllRead,
  patchAlertPrefs,
  sendTestAlert,
} from '@/features/alerts/data-access/alerts-api'
import { getPushToken } from '@/features/alerts/data-access/push-token'
import { requestAlertPermission } from '@/features/alerts/notification-permission'
import type { AlertsResponse } from '@/shared/api/types'

const KEY = ['alerts']

export function useAlerts() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const client = useQueryClient()
  const set = (data: AlertsResponse) => client.setQueryData(KEY, data)

  const query = useQuery({
    enabled: token !== null,
    queryFn: () => fetchAlerts(token as string),
    queryKey: KEY,
    refetchInterval: 30_000,
    staleTime: 15_000,
  })

  /** Asks for the notification permission, then tells the server to start watching this wallet. */
  const turnOn = useMutation({
    mutationFn: async () => {
      const permission = await requestAlertPermission()
      const pushToken = permission === 'granted' ? await getPushToken() : null
      return enableAlerts(token as string, pushToken)
    },
    onSuccess: set,
  })

  const readAll = useMutation({ mutationFn: () => markAllRead(token as string), onSuccess: set })

  const setPrefs = useMutation({
    mutationFn: (prefs: { drop?: boolean; followed?: boolean; pull?: boolean; summary?: boolean }) =>
      patchAlertPrefs(token as string, prefs),
    onSuccess: set,
  })

  const sendTest = useMutation({
    mutationFn: async () => {
      const permission = await requestAlertPermission()
      const pushToken = permission === 'granted' ? await getPushToken() : null
      if (!pushToken) {
        return {
          reason:
            permission === 'denied'
              ? 'Notification permission is off in Android Settings.'
              : 'Could not read an FCM token on this device build.',
          sent: false,
        }
      }
      return sendTestAlert(token as string, pushToken)
    },
  })

  return { query, readAll, sendTest, setPrefs, signedIn: token !== null, turnOn }
}
