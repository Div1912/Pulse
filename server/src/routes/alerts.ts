import { Hono } from 'hono'

import type { AlertsResponse } from '../api-types'
import { fail } from '../http'
import {
  alertPrefs,
  disableAlerts,
  enableAlerts,
  isEnabled,
  listAlerts,
  markAllRead,
  pushTokenOf,
  setAlertPrefs,
} from '../services/alert-store'
import { sendFcm } from '../services/fcm'
import { isExpoPushToken, isPushToken, sendPush } from '../services/push'
import { walletFromRequest } from './auth'

export const alerts = new Hono()

function snapshot(user: string): AlertsResponse {
  const list = listAlerts(user)
  return {
    alerts: list.map((a) => ({
      caption: a.caption,
      createdAt: new Date(a.at).toISOString(),
      id: a.id,
      label: a.label ?? null,
      mint: a.mint,
      read: a.readAt !== null,
      symbol: a.symbol,
      title: a.title,
      type: a.type,
    })),
    enabled: isEnabled(user),
    prefs: alertPrefs(user),
    unread: list.filter((a) => a.readAt === null).length,
  }
}

alerts.get('/alerts', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to see alerts.')
  return c.json(snapshot(user))
})

/** Turn alerts on. The push token is optional: without it alerts still land in the inbox. */
alerts.post('/alerts/enable', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to turn on alerts.')
  const body = (await c.req.json().catch(() => null)) as { pushToken?: unknown; quiet?: unknown } | null
  const token = isPushToken(body?.pushToken) ? body.pushToken : null
  enableAlerts(user, token)
  if (token && body?.quiet !== true)
    void sendPush({
      body: 'Price alerts, swap receipts, incoming transfers, and market settlements will now be delivered directly to this phone.',
      title: 'Pulse notifications enabled',
      to: token,
    })
  return c.json(snapshot(user))
})

/** Sends a live test push to the user's current device token and reports whether FCM accepted it. */
alerts.post('/alerts/test', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const body = (await c.req.json().catch(() => null)) as { pushToken?: unknown } | null
  const bodyToken = isPushToken(body?.pushToken) ? body.pushToken : null
  if (bodyToken) enableAlerts(user, bodyToken)
  const token = bodyToken ?? pushTokenOf(user)
  if (!token) {
    return c.json({ reason: 'No push token registered for this device build.', sent: false })
  }
  const title = 'Pulse notifications active'
  const message =
    'Real time push notifications are connected on this device for trades, incoming transfers, and price alerts.'
  if (isExpoPushToken(token)) {
    await sendPush({ body: message, title, to: token })
    return c.json({ reason: null, sent: true })
  }
  const result = await sendFcm({ body: message, title, token })
  return c.json({
    reason:
      result === 'sent'
        ? null
        : result === 'not_configured'
          ? 'Firebase push is not configured on the server.'
          : result === 'unregistered'
            ? 'Device token expired. Reopen the app and try again.'
            : 'Firebase delivery failed. Check server logs.',
    sent: result === 'sent',
  })
})

alerts.post('/alerts/disable', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  disableAlerts(user)
  return c.json(snapshot(user))
})

alerts.post('/alerts/read-all', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  markAllRead(user)
  return c.json(snapshot(user))
})

alerts.patch('/alerts/prefs', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const body = (await c.req.json().catch(() => null)) as {
    drop?: unknown
    followed?: unknown
    pull?: unknown
    summary?: unknown
  } | null
  setAlertPrefs(user, {
    drop: typeof body?.drop === 'boolean' ? body.drop : undefined,
    followed: typeof body?.followed === 'boolean' ? body.followed : undefined,
    summary: typeof body?.summary === 'boolean' ? body.summary : undefined,
    pull: typeof body?.pull === 'boolean' ? body.pull : undefined,
  })
  return c.json(snapshot(user))
})
