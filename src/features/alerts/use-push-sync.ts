import { useStore } from '@nanostores/react'
import { useEffect, useRef } from 'react'

import { enableAlerts } from '@/features/alerts/data-access/alerts-api'
import { getPushToken } from '@/features/alerts/data-access/push-token'
import {
  ensureAlertChannel,
  hasAlertPermission,
  requestAlertPermission,
} from '@/features/alerts/notification-permission'
import { $session } from '@/features/auth/session-store'
import { isBackendConfigured } from '@/shared/api/client'
import { kv } from '@/shared/storage'

const ASKED_KEY = 'pulse.push.permission.asked.v1'

/**
 * Keeps the phone's current FCM push token registered on the server whenever the user is signed in.
 * On first signed-in launch, politely requests Android notification permission once so incoming transfers,
 * stakes, and background market settlements reach the phone even when locked or closed.
 */
export function usePushTokenSync() {
  const session = useStore($session)
  const lastSynced = useRef<string | null>(null)

  useEffect(() => {
    if (!session || session.user.local || !isBackendConfigured) return
    let cancelled = false

    void (async () => {
      await ensureAlertChannel()
      let granted = await hasAlertPermission()
      if (!granted && kv.getString(ASKED_KEY) !== '1') {
        kv.set(ASKED_KEY, '1')
        granted = (await requestAlertPermission()) === 'granted'
      }
      if (cancelled || !granted) return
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
