import {
  AndroidImportance,
  AndroidNotificationVisibility,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications'
import { Platform } from 'react-native'

export type AlertPermission = 'denied' | 'granted'

export async function ensureAlertChannel(): Promise<void> {
  if (Platform.OS !== 'android') return
  // Android 13+ shows the permission prompt and rings high-priority alerts only when the channel exists.
  await Promise.all([
    setNotificationChannelAsync('alerts', {
      importance: AndroidImportance.HIGH,
      name: 'Alerts',
    }),
    setNotificationChannelAsync('trade_watch', {
      importance: AndroidImportance.HIGH,
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      name: 'Pulse Trade Watch',
      showBadge: false,
    }),
  ])
}

export async function hasAlertPermission(): Promise<boolean> {
  const current = await getPermissionsAsync()
  return current.granted
}

/** Asks Android for the notification permission. Declining never blocks the app. */
export async function requestAlertPermission(): Promise<AlertPermission> {
  await ensureAlertChannel()

  if (await hasAlertPermission()) return 'granted'

  const result = await requestPermissionsAsync()
  return result.granted ? 'granted' : 'denied'
}
