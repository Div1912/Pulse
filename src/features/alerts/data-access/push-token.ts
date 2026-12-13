import Constants from 'expo-constants'
import { getExpoPushTokenAsync } from 'expo-notifications'

/**
 * The Expo push token for this phone, or null when this build cannot get one (no EAS project id, or Firebase
 * is not set up yet). Alerts still reach the inbox without it.
 */
export async function getPushToken(): Promise<string | null> {
  try {
    const projectId =
      (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ??
      Constants.easConfig?.projectId
    if (!projectId) return null
    return (await getExpoPushTokenAsync({ projectId })).data
  } catch {
    return null
  }
}
