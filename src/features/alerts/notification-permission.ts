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
  // Android 13+ / Realme UI needs MAX importance, sound, vibration, and PUBLIC lockscreen visibility
  // so background push alerts wake heads-up banners and show cleanly on the lock screen.
  await Promise.all([
    setNotificationChannelAsync('alerts', {
      enableVibrate: true,
      importance: AndroidImportance.MAX,
      lightColor: '#61EE81',
      lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
      name: 'Pulse Activity & Alerts',
      showBadge: true,
      vibrationPattern: [0, 180, 100, 180],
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
