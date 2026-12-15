import { Hono } from 'hono'

import type { SyncedSettingsPayload, SyncedSettingsResponse } from '../api-types'
import { fail } from '../http'
import { getSettings, putSettings } from '../services/settings-store'
import { walletFromRequest } from './auth'

export const settings = new Hono()

settings.get('/settings', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Sign in to sync settings.')
  return c.json({ settings: getSettings(user), version: 1 } satisfies SyncedSettingsResponse)
})

settings.put('/settings', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Sign in to sync settings.')
  const body = (await c.req.json().catch(() => null)) as { settings?: Partial<SyncedSettingsPayload> } | null
  if (!body?.settings || typeof body.settings !== 'object') {
    return fail(c, 400, 'bad_request', 'Provide settings object.')
  }
  const merged = putSettings(user, body.settings)
  return c.json({ settings: merged, version: 1 } satisfies SyncedSettingsResponse)
})
