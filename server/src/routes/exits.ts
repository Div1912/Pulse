import { Hono } from 'hono'

import type { ExitsResponse } from '../api-types'
import { fail, upstreamDown } from '../http'
import { SL_CHOICES, TP_CHOICES, TRAIL_CHOICES, targets } from '../rules/exits'
import { parseExactAlertLevels } from '../rules/trigger'
import { tokenPools } from '../services/coingecko/rest'
import { activeExit, removeExit, exitsOf, setExit } from '../services/exit-store'
import { num } from '../services/token-safety'
import { walletFromRequest } from './auth'

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export const exits = new Hono()

exits.get('/exits', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to see your exits.')
  return c.json({ exits: exitsOf(user) } satisfies ExitsResponse)
})

/** Set take-profit / stop-loss levels for a token, measured from the price right now. */
exits.put('/exits/:mint', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to set exits.')
  const mint = c.req.param('mint')
  if (!MINT.test(mint)) return fail(c, 400, 'bad_mint', 'That is not a valid token address.')
  const body = (await c.req.json().catch(() => null)) as {
    slPct?: unknown
    slPriceUsd?: unknown
    tpPct?: unknown
    tpPriceUsd?: unknown
    trailPct?: unknown
  } | null
  const hasExact =
    body !== null &&
    ((body.slPriceUsd !== undefined && body.slPriceUsd !== null) ||
      (body.tpPriceUsd !== undefined && body.tpPriceUsd !== null))
  const tpPct = !hasExact && body?.tpPct !== null && body?.tpPct !== undefined ? Number(body.tpPct) : null
  const slPct = !hasExact && body?.slPct !== null && body?.slPct !== undefined ? Number(body.slPct) : null
  const trailPct = body?.trailPct === null || body?.trailPct === undefined ? null : Number(body.trailPct)
  if (trailPct !== null && !(TRAIL_CHOICES as readonly number[]).includes(trailPct)) {
    return fail(c, 400, 'bad_level', 'Choose one of the listed trailing-stop levels.')
  }
  if (
    !hasExact &&
    ((tpPct !== null && !(TP_CHOICES as readonly number[]).includes(tpPct)) ||
      (slPct !== null && !(SL_CHOICES as readonly number[]).includes(slPct)))
  ) {
    return fail(c, 400, 'bad_level', 'Choose one of the listed take-profit and stop-loss levels.')
  }
  if (!hasExact && tpPct === null && slPct === null && trailPct === null) {
    return fail(c, 400, 'bad_level', 'Pick at least a take-profit, a stop-loss or a trailing stop.')
  }

  if (activeExit(user, mint)?.orderId) {
    return fail(c, 409, 'onchain_order', 'This token has a Jupiter order. Cancel it first, then set new exits.')
  }

  try {
    const pools = await tokenPools(mint)
    const best = [...pools.value.data].sort(
      (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
    )[0]
    const price = num(best?.attributes.base_token_price_usd)
    if (price === null || price <= 0) return fail(c, 422, 'no_price', 'Pulse could not get a price to set exits from.')
    const symbol = pools.value.included?.find((t) => t.attributes.address === mint)?.attributes.symbol ?? 'TOKEN'
    if (hasExact && body) {
      const exact = parseExactAlertLevels(body, price)
      if (!exact.ok) return fail(c, 400, 'bad_level', exact.reason)
      setExit(user, {
        basePriceUsd: price,
        mint,
        slPct: exact.slPct,
        slPriceUsd: exact.slPriceUsd,
        symbol,
        tpPct: exact.tpPct,
        tpPriceUsd: exact.tpPriceUsd,
        trailPct,
      })
      return c.json({ exits: exitsOf(user) } satisfies ExitsResponse)
    }
    const levels = targets(price, tpPct, slPct)
    setExit(user, {
      basePriceUsd: price,
      mint,
      slPct,
      slPriceUsd: levels.slPriceUsd,
      symbol,
      tpPct,
      tpPriceUsd: levels.tpPriceUsd,
      trailPct,
    })
    return c.json({ exits: exitsOf(user) } satisfies ExitsResponse)
  } catch (error) {
    console.error('set exit failed', error)
    return upstreamDown(c)
  }
})

exits.delete('/exits/:mint', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  if (activeExit(user, c.req.param('mint'))?.orderId) {
    return fail(c, 409, 'onchain_order', 'This exit is a Jupiter order. Cancel the order to remove it.')
  }
  removeExit(user, c.req.param('mint'))
  return c.json({ exits: exitsOf(user) } satisfies ExitsResponse)
})
