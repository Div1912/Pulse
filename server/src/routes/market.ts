import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { FeedCard, FeedResponse, FeedTab } from '../api-types'
import { assess, num } from '../services/token-safety'
import {
  newPools,
  tokenInfo,
  tokenPools,
  trendingPools,
  type PoolsResponse,
  type TokenInfoResponse,
} from '../services/coingecko/rest'

async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))))
  return out
}

/** SKR, the Solana Mobile token (official address from solanamobile.com/skr). */
export const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3'

/** SKR's most liquid pool where SKR is the base token, as a one-pool list so it goes through the same checks. */
export function seekerPool(pools: PoolsResponse): PoolsResponse | null {
  const skr = (pools.included ?? []).find((t) => t.type === 'token' && t.attributes.address === SKR_MINT)
  if (!skr) return null
  const best = pools.data
    .filter((p) => p.relationships.base_token.data.id === skr.id)
    .sort((a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0))[0]
  return best ? { ...pools, data: [best], included: [skr] } : null
}

async function buildCards(pools: { at: number; value: PoolsResponse }, seeker = false): Promise<FeedCard[]> {
  const tokens = new Map(
    (pools.value.included ?? []).filter((t) => t.type === 'token').map((t) => [t.id, t.attributes]),
  )
  const seen = new Set<string>()
  const rows = pools.value.data.flatMap((pool) => {
    const token = tokens.get(pool.relationships.base_token.data.id)
    if (!token || seen.has(token.address)) return []
    seen.add(token.address)
    return [{ pool, token }]
  })

  const infos = await inBatches(rows, 5, async ({ token }) => {
    try {
      return await tokenInfo(token.address)
    } catch {
      return null
    }
  })

  return rows.map(({ pool, token }, index) => {
    const a = pool.attributes
    const info: { at: number; value: TokenInfoResponse } | null = infos[index] ?? null
    const { result: safety } = assess({ info, mint: token.address, pool: a, poolFetchedAt: pools.at })
    const liquidityUsd = num(a.reserve_in_usd)

    const tx = a.transactions.h1
    const context =
      safety.label === 'safe'
        ? tx
          ? `${tx.buys} buys · ${tx.sells} sells in 1 h`
          : 'Checked just now'
        : (safety.reason ?? '')

    return {
      change1hPct: num(a.price_change_percentage.h1),
      context,
      imageUrl: token.image_url,
      label: safety.label,
      liquidityUsd,
      mint: token.address,
      name: token.name,
      poolAddress: a.address,
      priceUsd: a.base_token_price_usd,
      reason: safety.reason,
      score: safety.score,
      seeker,
      symbol: token.symbol,
    }
  })
}

export const market = new Hono()

market.get('/feed', async (c) => {
  const tab = (c.req.query('tab') ?? 'trending') as FeedTab
  if (tab !== 'trending' && tab !== 'new' && tab !== 'smart') return fail(c, 400, 'bad_tab', 'Unknown feed tab.')

  // Smart money is built in a later phase (P8): an honest empty list until then.
  if (tab === 'smart') {
    return c.json({ cards: [], tab, updatedAt: new Date().toISOString() } satisfies FeedResponse)
  }

  try {
    const pools = await (tab === 'trending' ? trendingPools() : newPools())
    let cards = await buildCards(pools)
    if (tab === 'trending') {
      // SKR is always on Trending, first, with its own safety label. If CoinGecko has no SKR pool, it is left out.
      try {
        const skr = await tokenPools(SKR_MINT)
        const one = seekerPool(skr.value)
        const pinned = one ? await buildCards({ at: skr.at, value: one }, true) : []
        cards = [...pinned, ...cards.filter((card) => card.mint !== SKR_MINT)]
      } catch (error) {
        console.error('SKR pool failed', error)
      }
    }
    return c.json({ cards, tab, updatedAt: new Date(pools.at).toISOString() } satisfies FeedResponse)
  } catch (error) {
    console.error('feed failed', error)
    return upstreamDown(c)
  }
})
