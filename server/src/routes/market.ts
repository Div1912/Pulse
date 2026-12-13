import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { FeedCard, FeedResponse, FeedTab } from '../api-types'
import { getSmartMoney, smartHoldersNow } from '../services/smart-money'
import { assess, num } from '../services/token-safety'
import { feedContext } from '../rules/feed-context'
import { cleanSearch, MAJOR_MINTS } from '../rules/majors'
import {
  feedPools,
  searchPools,
  tokenInfo,
  tokenTrades,
  tokenPools,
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

/** A token's most liquid pool where it is the base token, as a one-pool list so it goes through the same checks. */
export function bestBasePool(pools: PoolsResponse, mint: string): PoolsResponse | null {
  const token = (pools.included ?? []).find((t) => t.type === 'token' && t.attributes.address === mint)
  if (!token) return null
  const best = pools.data
    .filter((p) => p.relationships.base_token.data.id === token.id)
    .sort((a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0))[0]
  return best ? { ...pools, data: [best], included: [token] } : null
}

export const seekerPool = (pools: PoolsResponse) => bestBasePool(pools, SKR_MINT)

/** Cards for tokens smart wallets hold (plan §05 feed "Smart money" tab: "3 smart wallets in"). */
async function smartCards(): Promise<{ at: number; cards: FeedCard[] }> {
  const smart = await getSmartMoney()
  const cards = await inBatches(smart.heldTokens, 4, async (held) => {
    try {
      const pools = await tokenPools(held.mint)
      const one = bestBasePool(pools.value, held.mint)
      if (!one) return []
      const [card] = await buildCards({ at: pools.at, value: one })
      if (!card) return []
      const whale = smart.recentBuys.find((b) => b.mint === held.mint)
      const who = `${held.smartHolders} smart ${held.smartHolders === 1 ? 'wallet' : 'wallets'} in`
      const context =
        card.label === 'safe' || card.label === 'unknown'
          ? whale
            ? `${who} · one bought ${compactUsd(whale.amountUsd)}`
            : who
          : `${who} · ${card.reason ?? ''}`
      return [{ ...card, context }]
    } catch {
      return []
    }
  })
  return { at: Date.parse(smart.updatedAt), cards: cards.flat() }
}

const compactUsd = (n: number) => (n >= 1000 ? `$${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : `$${Math.round(n)}`)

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
  // Whale buys come from the token's recent trades (cached 60 s); smart holders from the smart-money ranking.
  const trades = await inBatches(rows, 5, async ({ token }) => {
    try {
      return (await tokenTrades(token.address)).value.data
    } catch {
      return null
    }
  })
  const smartHolders = smartHoldersNow()
  const now = Date.now()

  return rows.map(({ pool, token }, index) => {
    const a = pool.attributes
    const info: { at: number; value: TokenInfoResponse } | null = infos[index] ?? null
    const { result: safety } = assess({ info, mint: token.address, pool: a, poolFetchedAt: pools.at })
    const liquidityUsd = num(a.reserve_in_usd)

    const tx = a.transactions.h1
    const context = feedContext({
      buysH1: tx?.buys ?? null,
      label: safety.label,
      mint: token.address,
      now,
      reason: safety.reason,
      sellsH1: tx?.sells ?? null,
      smartHolders: smartHolders.get(token.address) ?? 0,
      trades: trades[index] ?? null,
      volumeH1: num(a.volume_usd?.h1),
      volumeH24: num(a.volume_usd?.h24),
    })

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

/** Cards for the well-known tokens (SOL, JUP, BTC, ETH …). Cached a minute so the list costs few CoinGecko calls. */
let topCache: { at: number; cards: FeedCard[] } | null = null
async function topCards(): Promise<{ at: number; cards: FeedCard[] }> {
  if (topCache && Date.now() - topCache.at < 60_000) return topCache
  const found = await inBatches([...MAJOR_MINTS], 4, async (mint) => {
    try {
      const pools = await tokenPools(mint)
      const one = bestBasePool(pools.value, mint)
      return one ? await buildCards({ at: pools.at, value: one }) : []
    } catch {
      return []
    }
  })
  topCache = { at: Date.now(), cards: found.flat() }
  return topCache
}

export const market = new Hono()

/** Search by name, symbol or address. Results are the most liquid pool of each token, with the usual safety label. */
market.get('/search', async (c) => {
  const q = cleanSearch(c.req.query('q'))
  if (!q) return c.json({ cards: [], tab: 'top', updatedAt: new Date().toISOString() } satisfies FeedResponse)
  try {
    const pools = await searchPools(q)
    const reserve = (p: (typeof pools.value.data)[number]) => num(p.attributes.reserve_in_usd) ?? 0
    const data = [...pools.value.data].sort((a, b) => reserve(b) - reserve(a))
    const cards = await buildCards({ at: pools.at, value: { ...pools.value, data } })
    return c.json({
      cards: cards.slice(0, 10),
      tab: 'top',
      updatedAt: new Date(pools.at).toISOString(),
    } satisfies FeedResponse)
  } catch (error) {
    console.error('search failed', error)
    return upstreamDown(c)
  }
})

market.get('/feed', async (c) => {
  const tab = (c.req.query('tab') ?? 'trending') as FeedTab
  if (tab !== 'top' && tab !== 'trending' && tab !== 'new' && tab !== 'smart') {
    return fail(c, 400, 'bad_tab', 'Unknown feed tab.')
  }

  if (tab === 'top') {
    try {
      const { at, cards } = await topCards()
      return c.json({ cards, tab, updatedAt: new Date(at).toISOString() } satisfies FeedResponse)
    } catch (error) {
      console.error('top feed failed', error)
      return upstreamDown(c)
    }
  }

  if (tab === 'smart') {
    try {
      const { at, cards } = await smartCards()
      return c.json({ cards, tab, updatedAt: new Date(at).toISOString() } satisfies FeedResponse)
    } catch (error) {
      console.error('smart feed failed', error)
      return upstreamDown(c)
    }
  }

  try {
    const pools = await feedPools(tab)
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
