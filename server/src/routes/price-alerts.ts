import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type { PriceAlert, PriceAlertDirection, PriceAlertsResponse } from '../api-types'
import { fail } from '../http'
import { DEFAULT_COOLDOWN_MIN } from '../rules/price-alerts'
import { tokenPools } from '../services/coingecko/rest'
import { addPriceAlert, deletePriceAlert, listPriceAlerts, updatePriceAlert } from '../services/price-alert-store'
import { num } from '../services/token-safety'
import { walletFromRequest } from './auth'

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const DIRECTIONS: readonly PriceAlertDirection[] = ['above', 'below', 'move_pct']

export const priceAlerts = new Hono()

priceAlerts.get('/alerts/price', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to see your price alerts.')
  return c.json({ alerts: listPriceAlerts(user) } satisfies PriceAlertsResponse)
})

priceAlerts.post('/alerts/price', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to create a price alert.')

  const body = (await c.req.json().catch(() => null)) as {
    cooldownMin?: unknown
    currentPriceUsd?: unknown
    direction?: unknown
    kind?: unknown
    mint?: unknown
    pct?: unknown
    repeat?: unknown
    symbol?: unknown
    targetPriceUsd?: unknown
    windowMin?: unknown
  } | null

  const kind = body?.kind === 'perp' ? 'perp' : 'spot'
  const mint = typeof body?.mint === 'string' && MINT.test(body.mint.trim()) ? body.mint.trim() : null
  if (kind === 'spot' && !mint) return fail(c, 400, 'bad_mint', 'Provide a valid Solana token mint.')

  const direction =
    typeof body?.direction === 'string' && (DIRECTIONS as readonly string[]).includes(body.direction)
      ? (body.direction as PriceAlertDirection)
      : null
  if (!direction) return fail(c, 400, 'bad_direction', 'Choose above, below, or move_pct.')

  let targetPriceUsd: number | null = null
  let pct: number | null = null
  let windowMin: number | null = null

  if (direction === 'above' || direction === 'below') {
    const t = Number(body?.targetPriceUsd)
    if (!Number.isFinite(t) || t <= 0) return fail(c, 400, 'bad_price', 'Enter a positive target price.')
    targetPriceUsd = t
  } else {
    const p = Number(body?.pct)
    if (!Number.isFinite(p) || p < 0.5 || p > 500) {
      return fail(c, 400, 'bad_pct', 'Enter a % move between 0.5% and 500%.')
    }
    const w = Number(body?.windowMin ?? 15)
    if (!Number.isFinite(w) || w < 1 || w > 1440) {
      return fail(c, 400, 'bad_window', 'Window must be between 1 and 1440 minutes.')
    }
    pct = p
    windowMin = Math.round(w)
  }

  let symbol =
    typeof body?.symbol === 'string' && body.symbol.trim() ? body.symbol.trim().toUpperCase().slice(0, 16) : ''
  let lastPriceUsd =
    typeof body?.currentPriceUsd === 'number' && Number.isFinite(body.currentPriceUsd) && body.currentPriceUsd > 0
      ? body.currentPriceUsd
      : null

  if (kind === 'spot' && mint && (lastPriceUsd === null || !symbol)) {
    try {
      const pools = await tokenPools(mint)
      const best = [...pools.value.data].sort(
        (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
      )[0]
      const live = num(best?.attributes.base_token_price_usd)
      if (lastPriceUsd === null && live !== null && live > 0) lastPriceUsd = live
      if (!symbol) {
        symbol = pools.value.included?.find((t) => t.attributes.address === mint)?.attributes.symbol ?? 'TOKEN'
      }
    } catch {
      if (!symbol) symbol = 'TOKEN'
    }
  }
  if (!symbol) return fail(c, 400, 'bad_symbol', 'Provide a token symbol.')

  const repeat = Boolean(body?.repeat)
  const rawCooldown = Number(body?.cooldownMin ?? DEFAULT_COOLDOWN_MIN)
  const cooldownMin =
    Number.isFinite(rawCooldown) && rawCooldown >= 1 ? Math.min(1440, Math.round(rawCooldown)) : DEFAULT_COOLDOWN_MIN

  const alert: PriceAlert = {
    cooldownMin,
    createdAt: Date.now(),
    direction,
    enabled: true,
    id: randomUUID(),
    kind,
    lastFiredAt: null,
    lastPriceUsd,
    mint,
    pct,
    repeat,
    symbol,
    targetPriceUsd,
    windowMin,
  }

  const saved = addPriceAlert(user, alert)
  if (!saved.ok) return fail(c, 400, 'limit_reached', saved.reason)
  return c.json({ alert: saved.alert, alerts: listPriceAlerts(user) }, 201)
})

priceAlerts.patch('/alerts/price/:id', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')

  const body = (await c.req.json().catch(() => null)) as {
    cooldownMin?: unknown
    enabled?: unknown
    pct?: unknown
    repeat?: unknown
    targetPriceUsd?: unknown
    windowMin?: unknown
  } | null

  const updated = updatePriceAlert(user, c.req.param('id'), (current) => ({
    ...current,
    cooldownMin:
      typeof body?.cooldownMin === 'number' && Number.isFinite(body.cooldownMin) && body.cooldownMin >= 1
        ? Math.min(1440, Math.round(body.cooldownMin))
        : current.cooldownMin,
    enabled: typeof body?.enabled === 'boolean' ? body.enabled : current.enabled,
    pct:
      typeof body?.pct === 'number' && Number.isFinite(body.pct) && body.pct >= 0.5 && body.pct <= 500
        ? body.pct
        : current.pct,
    repeat: typeof body?.repeat === 'boolean' ? body.repeat : current.repeat,
    targetPriceUsd:
      typeof body?.targetPriceUsd === 'number' && Number.isFinite(body.targetPriceUsd) && body.targetPriceUsd > 0
        ? body.targetPriceUsd
        : current.targetPriceUsd,
    windowMin:
      typeof body?.windowMin === 'number' && Number.isFinite(body.windowMin) && body.windowMin >= 1
        ? Math.min(1440, Math.round(body.windowMin))
        : current.windowMin,
  }))
  if (!updated) return fail(c, 404, 'not_found', 'Price alert not found.')
  return c.json({ alert: updated, alerts: listPriceAlerts(user) })
})

priceAlerts.delete('/alerts/price/:id', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  if (!deletePriceAlert(user, c.req.param('id'))) {
    return fail(c, 404, 'not_found', 'Price alert not found.')
  }
  return c.json({ alerts: listPriceAlerts(user) } satisfies PriceAlertsResponse)
})
