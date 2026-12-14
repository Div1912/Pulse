import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'

import { enableAlerts } from '@/features/alerts/data-access/alerts-api'
import { getPushToken } from '@/features/alerts/data-access/push-token'
import { ensureAlertChannel, hasAlertPermission } from '@/features/alerts/notification-permission'
import { $session } from '@/features/auth/session-store'
import { isBackendConfigured } from '@/shared/api/client'

/**
 * Keeps the phone's current FCM push token registered on the server whenever the user is signed in and Android
 * notification permission is already granted (so token rotation or earlier failed saves heal silently).
 */
export function usePushTokenSync() {
  const session = useStore($session)
  const lastSynced = useRef<string | null>(null)

  useEffect(() => {
    if (!session || session.user.local || !isBackendConfigured) return
    let cancelled = false

    void (async () => {
      await ensureAlertChannel()
      if (!(await hasAlertPermission())) return
      const pushToken = await getPushToken()
      if (cancelled || !pushToken) return
      const key = `${session.user.wallet}:${pushToken}`
      if (lastSynced.current === key) return
      await enableAlerts(session.token, pushToken, true)
      if (!cancelled) lastSynced.current = key
    })().catch(() => undefined)

    return () => {
      cancelled = true
    }
  }, [session])
}
