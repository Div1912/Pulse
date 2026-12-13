/** Expo Push API (FCM under the hood on Android). Failures are logged and never block the inbox. */
const ENDPOINT = 'https://exp.host/--/api/v2/push/send'

export const isExpoPushToken = (token: unknown): token is string =>
  typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)

export async function sendPush(args: {
  body: string
  categoryId?: string
  data?: Record<string, string>
  title: string
  to: string
}) {
  try {
    const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' }
    if (process.env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`
    const response = await fetch(ENDPOINT, {
      body: JSON.stringify({ ...args, channelId: 'alerts', priority: 'high', sound: 'default' }),
      headers,
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) console.error('push failed', response.status)
  } catch (error) {
    console.error('push failed', error)
  }
}
