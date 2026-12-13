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
  setAlertPrefs,
} from '../services/alert-store'
import { isExpoPushToken, sendPush } from '../services/push'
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
  const body = (await c.req.json().catch(() => null)) as { pushToken?: unknown } | null
  const token = isExpoPushToken(body?.pushToken) ? body.pushToken : null
  enableAlerts(user, token)
  if (token)
    void sendPush({ body: 'We will tell you when a coin you hold drops.', title: 'Pulse alerts are on', to: token })
  return c.json(snapshot(user))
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
