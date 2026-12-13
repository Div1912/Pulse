import { getDevicePushTokenAsync } from 'expo-notifications'
import { Platform } from 'react-native'

/**
 * This phone's Firebase (FCM) registration token, or null when this build cannot get one (not an Android build, or
 * built without google-services.json). The server sends pushes straight to Firebase with it. Alerts still reach the
 * inbox without a token.
 */
export async function getPushToken(): Promise<string | null> {
  if (Platform.OS !== 'android') return null
  try {
    const token = await getDevicePushTokenAsync()
    return typeof token.data === 'string' && token.data.length > 0 ? token.data : null
  } catch {
    return null
  }
}
