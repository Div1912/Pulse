import {
  AndroidImportance,
  getPermissionsAsync,
  requestPermissionsAsync,
  setNotificationChannelAsync,
} from 'expo-notifications'
import { Platform } from 'react-native'

export type AlertPermission = 'denied' | 'granted'

/** Asks Android for the notification permission. Declining never blocks the app. */
export async function requestAlertPermission(): Promise<AlertPermission> {
  if (Platform.OS === 'android') {
    // Android 13+ shows the permission prompt only after at least one channel exists.
    await setNotificationChannelAsync('alerts', {
      importance: AndroidImportance.HIGH,
      name: 'Alerts',
    })
  }

  const current = await getPermissionsAsync()
  if (current.granted) return 'granted'

  const result = await requestPermissionsAsync()
  return result.granted ? 'granted' : 'denied'
}
