import { Hono } from 'hono'

import type { OrderRow, OrdersResponse } from '../api-types'
import { fail } from '../http'
import { exitsOf } from '../services/exit-store'
import { USDC_MINT } from '../services/jupiter'
import { activeOrders } from '../services/jupiter-trigger'
import { accountView, perpMarkets, traderState } from '../services/phoenix'
import { walletFromRequest } from './auth'

export const orders = new Hono()

const jupToken = (header: string | undefined) => (header && header.length > 20 ? header : null)

/**
 * Unified Orders Hub (T4 + C2):
 * Merges Pulse exit alerts, live Jupiter Trigger V2 orders (tagging non-Pulse orders as `external`),
 * and Phoenix Eternal open perp orders into one sortable list.
 */
orders.get('/orders', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Sign in to view your open orders.')

  const rows: OrderRow[] = []
  const pulseExits = exitsOf(user).filter((e) => e.status === 'active')
  const knownJupiterIds = new Set<string>()

  for (const ex of pulseExits) {
    if (ex.orderId) knownJupiterIds.add(ex.orderId)
    rows.push({
      cancellable: true,
      createdAt: ex.createdAt,
      expiresAt: null,
      id: ex.orderId ? `jup:${ex.orderId}` : `exit:${ex.mint}`,
      kind: ex.trailPct ? 'trailing' : 'tp_sl',
      mint: ex.mint,
      orderId: ex.orderId ?? null,
      side: 'sell',
      sizeUsd: null,
      slPriceUsd: ex.slPriceUsd,
      source: 'pulse',
      symbol: ex.symbol,
      tpPriceUsd: ex.tpPriceUsd,
      triggerPriceUsd: null,
      venue: ex.orderId ? 'jupiter' : 'pulse_alert',
    })
  }

  const jt = jupToken(c.req.header('x-jupiter-token'))
  if (jt) {
    try {
      const jup = await activeOrders(jt)
      for (const o of jup.orders ?? []) {
        if (knownJupiterIds.has(o.id)) continue
        const isBuy = o.inputMint === USDC_MINT
        const price = o.triggerPriceUsd !== null && o.triggerPriceUsd !== undefined ? Number(o.triggerPriceUsd) : null
        const expMs = typeof o.expiresAt === 'number' ? o.expiresAt : Date.parse(String(o.expiresAt))
        rows.push({
          cancellable: true,
          createdAt: o.createdAt,
          expiresAt: Number.isFinite(expMs) ? new Date(expMs).toISOString() : null,
          id: `jup:${o.id}`,
          kind: o.trailingBps ? 'trailing' : isBuy ? 'limit_buy' : 'limit_sell',
          mint: isBuy ? o.outputMint : o.inputMint,
          orderId: o.id,
          side: isBuy ? 'buy' : 'sell',
          sizeUsd: null,
          slPriceUsd: null,
          source: 'external',
          symbol: (isBuy ? o.outputMint : o.inputMint).slice(0, 6),
          tpPriceUsd: null,
          triggerPriceUsd: price !== null && Number.isFinite(price) ? price : null,
          venue: 'jupiter',
        })
      }
    } catch {
      // Ignore expired Jupiter token — Pulse & Phoenix orders still return cleanly.
    }
  }

  try {
    const [state, markets] = await Promise.all([traderState(user), perpMarkets()])
    const perp = accountView(state, markets)
    if (perp.registered && Array.isArray(perp.orders)) {
      for (const po of perp.orders) {
        rows.push({
          cancellable: true,
          createdAt: new Date().toISOString(),
          expiresAt: null,
          id: `phx:${po.symbol}:${po.subaccountIndex}`,
          kind: 'perp_limit',
          mint: null,
          orderId: String(po.subaccountIndex),
          side: po.side === 'long' ? 'buy' : 'sell',
          sizeUsd: po.size * po.priceUsd,
          slPriceUsd: null,
          source: 'pulse',
          symbol: po.symbol,
          tpPriceUsd: null,
          triggerPriceUsd: po.priceUsd,
          venue: 'phoenix',
        })
      }
    }
  } catch {
    // Phoenix account unavailable or unregistered; continue cleanly.
  }

  return c.json({ orders: rows } satisfies OrdersResponse)
})
