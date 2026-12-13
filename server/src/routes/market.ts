import { Hono } from 'hono'

import type { FeedCard, FeedResponse, FeedTab } from '../api-types'
import { evaluateSafety } from '../rules/safety'
import { liquidityChange1h, recordLiquidity } from '../services/liquidity-history'
import {
  newPools,
  tokenInfo,
  trendingPools,
  type PoolsResponse,
  type TokenInfoResponse,
} from '../services/coingecko/rest'

/** Known programs and stablecoins: authority checks are skipped (D-06). */
const MAJOR_MINTS = new Set([
  'So11111111111111111111111111111111111111112', // wSOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
  'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', // JUP
])

const num = (value: string | null | undefined) => {
  if (value === null || value === undefined) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

async function inBatches<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))))
  return out
}

async function buildCards(pools: { at: number; value: PoolsResponse }): Promise<FeedCard[]> {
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
    const liquidityUsd = num(a.reserve_in_usd)
    if (liquidityUsd !== null) recordLiquidity(a.address, liquidityUsd)
    const attrs = info?.value.data.attributes
    const now = Date.now()

    const safety = evaluateSafety({
      createdAt: a.pool_created_at,
      dataAgeMs: now - Math.min(pools.at, info?.at ?? 0),
      freezeAuthority: attrs?.freeze_authority ?? null,
      gtScore: attrs?.gt_score ?? null,
      isHoneypot: attrs?.is_honeypot ?? null,
      isMajor: MAJOR_MINTS.has(token.address),
      liquidityChange1hPct: liquidityChange1h(a.address),
      liquidityUsd,
      mintAuthority: attrs?.mint_authority ?? null,
      now,
      top10Pct: num(attrs?.holders?.distribution_percentage?.top_10),
    })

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
      symbol: token.symbol,
    }
  })
}

export const market = new Hono()

market.get('/feed', async (c) => {
  const tab = (c.req.query('tab') ?? 'trending') as FeedTab
  if (tab !== 'trending' && tab !== 'new' && tab !== 'smart') return c.json({ error: 'bad_tab' }, 400)

  // Smart money is built in a later phase (P8): an honest empty list until then.
  if (tab === 'smart') {
    return c.json({ cards: [], tab, updatedAt: new Date().toISOString() } satisfies FeedResponse)
  }

  try {
    const pools = await (tab === 'trending' ? trendingPools() : newPools())
    const cards = await buildCards(pools)
    return c.json({ cards, tab, updatedAt: new Date(pools.at).toISOString() } satisfies FeedResponse)
  } catch (error) {
    console.error('feed failed', error)
    return c.json({ error: 'upstream_unavailable' }, 502)
  }
})
