import {
  cancelScheduledNotificationAsync,
  dismissNotificationAsync,
  scheduleNotificationAsync,
} from 'expo-notifications'
import { NativeModules, Platform } from 'react-native'

import { ensureAlertChannel, hasAlertPermission } from '@/features/alerts/notification-permission'
import { watchRouteFor } from '@/features/watch/watch-api'
import type { WatchSession } from '@/shared/api/types'

interface NativeTradeWatchBridge {
  cancel: (id: string) => void
  getCapabilities: () => Promise<{
    canPostPromotedNotifications: boolean
    sdkInt: number
    supportsAndroid16LiveUpdates: boolean
  }>
  openPromotionSettings: () => void
  showOrUpdate: (
    id: string,
    title: string,
    body: string,
    shortBadge: string,
    route: string,
    progressPct: number,
    expiresAtMs: number,
    ongoing: boolean,
  ) => void
}

const nativeWatch = (NativeModules as { PulseTradeWatch?: NativeTradeWatchBridge }).PulseTradeWatch ?? null
const EXPO_ID_PREFIX = 'trade-watch-'
const lastUrgency = new Map<string, string>()

export interface WatchCapabilities {
  canPostPromotedNotifications: boolean
  nativeModuleAvailable: boolean
  sdkInt: number
  supportsAndroid16LiveUpdates: boolean
}

export async function getWatchCapabilities(): Promise<WatchCapabilities> {
  if (Platform.OS !== 'android') {
    return {
      canPostPromotedNotifications: false,
      nativeModuleAvailable: false,
      sdkInt: 0,
      supportsAndroid16LiveUpdates: false,
    }
  }
  if (nativeWatch) {
    try {
      const res = await nativeWatch.getCapabilities()
      return { ...res, nativeModuleAvailable: true }
    } catch {
      // Fall through cleanly to JS detection
    }
  }
  const sdkInt = typeof Platform.Version === 'number' ? Platform.Version : Number(Platform.Version) || 0
  return {
    canPostPromotedNotifications: false,
    nativeModuleAvailable: false,
    sdkInt,
    supportsAndroid16LiveUpdates: sdkInt >= 36,
  }
}

export function openLiveUpdateSettings(): void {
  if (Platform.OS === 'android' && nativeWatch) {
    try {
      nativeWatch.openPromotionSettings()
    } catch {
      // Ignore on unsupported devices
    }
  }
}

export async function syncWatchNotification(session: WatchSession): Promise<'native' | 'notification' | 'none'> {
  if (Platform.OS !== 'android') return 'none'
  await ensureAlertChannel()
  if (!(await hasAlertPermission())) return 'none'

  const { snapshot, target } = session
  const ongoing = session.status === 'active'
  const nav = watchRouteFor(target)

  if (nativeWatch) {
    try {
      nativeWatch.showOrUpdate(
        session.id,
        snapshot.title,
        snapshot.body,
        snapshot.shortBadge,
        nav.routeString,
        snapshot.progressPct,
        session.expiresAt,
        ongoing,
      )
      return 'native'
    } catch {
      // Fall back to expo-notifications below
    }
  }

  const prev = lastUrgency.get(session.id)
  const alertNoise = snapshot.urgency !== prev && (snapshot.urgency === 'warning' || snapshot.urgency === 'critical')
  lastUrgency.set(session.id, snapshot.urgency)

  try {
    await scheduleNotificationAsync({
      content: {
        autoDismiss: !ongoing,
        body: snapshot.body,
        categoryIdentifier: 'trade_watch',
        data: {
          kind: target.kind,
          ...(nav.mint ? { mint: nav.mint } : {}),
          route: nav.routeString,
          screen: nav.screen,
          symbol: target.symbol,
          type: 'trade_watch',
          watchId: session.id,
        },
        sound: alertNoise,
        sticky: ongoing,
        title: snapshot.title,
      },
      identifier: `${EXPO_ID_PREFIX}${session.id}`,
      trigger: { channelId: 'trade_watch' },
    })
    return 'notification'
  } catch {
    return 'none'
  }
}

export async function dismissWatchNotification(watchId: string): Promise<void> {
  lastUrgency.delete(watchId)
  if (nativeWatch) {
    try {
      nativeWatch.cancel(watchId)
    } catch {
      // Ignore
    }
  }
  await Promise.allSettled([
    dismissNotificationAsync(`${EXPO_ID_PREFIX}${watchId}`),
    cancelScheduledNotificationAsync(`${EXPO_ID_PREFIX}${watchId}`),
  ])
}
