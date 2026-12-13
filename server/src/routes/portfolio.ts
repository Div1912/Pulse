import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { Holding, PortfolioResponse } from '../api-types'
import { buildPositions } from '../rules/positions'
import { tradesOf } from '../services/trade-store'
import { walletFromRequest } from './auth'
import { walletBalances } from '../services/coingecko/rest'
import { num } from '../services/token-safety'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const SETTLE_MS = 3 * 60_000
const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'

export const portfolio = new Hono()

portfolio.get('/portfolio/:address', async (c) => {
  const address = c.req.param('address')
  if (!ADDRESS.test(address)) return fail(c, 400, 'bad_address', 'That is not a valid wallet address.')

  // Pulse trade history is shown only to the wallet's own signed-in session; lookups of other wallets get holdings only.
  const isOwner = (await walletFromRequest(c.req.header('authorization'))) === address

  try {
    const res = await walletBalances(address)
    const holdings: Holding[] = res.value.data.attributes.balances.flatMap((b) => {
      const valueUsd = num(b.value_usd)
      if (valueUsd === null || b.balance === null) return []
      return [
        {
          balance: b.balance,
          change24hPct: num(b.h24_price_change_percentage),
          mint: b.token_type === 'native' ? WRAPPED_SOL : b.address,
          name: b.name,
          priceUsd: num(b.price_usd),
          symbol: b.symbol,
          valueUsd,
        },
      ]
    })

    const totalValueUsd = holdings.reduce((sum, h) => sum + h.valueUsd, 0)
    // Value a day ago for each holding = value / (1 + change). Holdings without a change figure are left out of the delta.
    let changeUsd = 0
    let base = 0
    for (const h of holdings) {
      if (h.change24hPct === null || h.change24hPct <= -100) continue
      const before = h.valueUsd / (1 + h.change24hPct / 100)
      changeUsd += h.valueUsd - before
      base += before
    }

    // A trade from the last few minutes may not show in CoinGecko's balances yet; leave that token out for now
    // rather than showing a false −100 %.
    const values = new Map(holdings.map((h) => [h.mint, h.valueUsd]))
    const settling = new Set(
      tradesOf(address)
        .filter((t) => Date.now() - t.at < SETTLE_MS && !values.has(t.mint))
        .map((t) => t.mint),
    )
    const positions = !isOwner
      ? []
      : buildPositions(
          tradesOf(address).filter((t) => !settling.has(t.mint)),
          values,
        )

    return c.json({
      address,
      allTimePnlUsd: positions.length > 0 ? positions.reduce((sum, p) => sum + p.pnlUsd, 0) : null,
      positions,
      change24hPct: base > 0 ? (changeUsd / base) * 100 : null,
      change24hUsd: base > 0 ? changeUsd : null,
      holdings,
      totalValueUsd,
      updatedAt: new Date(res.at).toISOString(),
    } satisfies PortfolioResponse)
  } catch (error) {
    console.error('portfolio failed', error)
    return upstreamDown(c)
  }
})
