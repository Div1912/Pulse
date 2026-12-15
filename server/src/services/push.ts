import { forgetPushToken } from './alert-store'
import { sendFcm } from './fcm'

/**
 * Push delivery. The app sends its native Firebase (FCM) token and the server calls Firebase directly. Expo push
 * tokens are still accepted so an older build keeps working. Failures are logged and never block the inbox.
 */
const EXPO_ENDPOINT = 'https://exp.host/--/api/v2/push/send'

export const isExpoPushToken = (token: unknown): token is string =>
  typeof token === 'string' && /^Expo(nent)?PushToken\[[^\]]+\]$/.test(token)

/** FCM registration tokens look like `<id>:APA91b...`, url-safe characters only. */
export const isFcmToken = (token: unknown): token is string =>
  typeof token === 'string' && token.length <= 4096 && /^[\w-]{6,}:[\w-]{50,}$/.test(token)

export const isPushToken = (token: unknown): token is string => isExpoPushToken(token) || isFcmToken(token)

function cleanPushText(raw: string): string {
  return raw
    .replace(/\s+[—–]\s+/g, '. ')
    .replace(/\s+/g, ' ')
    .trim()
}

export async function sendPush(args: {
  body: string
  categoryId?: string
  channelId?: string
  data?: Record<string, string>
  tag?: string
  title: string
  to: string
}) {
  const cleanArgs = { ...args, body: cleanPushText(args.body), title: cleanPushText(args.title) }
  if (!isExpoPushToken(cleanArgs.to)) {
    const { to, ...rest } = cleanArgs
    if ((await sendFcm({ ...rest, token: to })) === 'unregistered') forgetPushToken(to)
    return
  }
  try {
    const headers: Record<string, string> = { accept: 'application/json', 'content-type': 'application/json' }
    if (process.env.EXPO_ACCESS_TOKEN) headers.authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`
    const response = await fetch(EXPO_ENDPOINT, {
      body: JSON.stringify({
        ...cleanArgs,
        channelId: cleanArgs.channelId ?? 'alerts',
        priority: 'high',
        sound: 'default',
      }),
      headers,
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) console.error('push failed', response.status)
  } catch (error) {
    console.error('push failed', error)
  }
}
