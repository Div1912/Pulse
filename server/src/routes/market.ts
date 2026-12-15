import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { ExploreItem, ExploreResponse, FeedCard, FeedResponse, FeedTab } from '../api-types'
import { getSmartMoney, smartHoldersNow } from '../services/smart-money'
import { assess, num } from '../services/token-safety'
import { feedContext } from '../rules/feed-context'
import { applyScreenerFilter, parseScreenerQuery } from '../rules/feed-filter'
import { CATEGORIES, cleanSearch, isCategory, isXStock, MAJOR_MINTS, sameSymbol } from '../rules/majors'
import { perpMarkets } from '../services/phoenix'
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

/**
 * Cards for a fixed list of tokens, cached a minute per list. With an expected symbol, a token is kept only when
 * CoinGecko reports that symbol for the mint.
 */
const curatedCache = new Map<string, { at: number; cards: FeedCard[]; volumeUsd: number }>()
async function curatedCards(key: string, entries: readonly (readonly [string, string | null])[]) {
  const hit = curatedCache.get(key)
  if (hit && Date.now() - hit.at < 60_000) return hit
  let volumeUsd = 0
  const found = await inBatches([...entries], 4, async ([mint, symbol]) => {
    try {
      const pools = await tokenPools(mint)
      const one = bestBasePool(pools.value, mint)
      const token = one?.included?.[0]?.attributes
      if (!one || !token || (symbol !== null && !sameSymbol(symbol, token.symbol))) return []
      volumeUsd += num(one.data[0]?.attributes.volume_usd?.h24) ?? 0
      return await buildCards({ at: pools.at, value: one })
    } catch {
      return []
    }
  })
  const entry = { at: Date.now(), cards: found.flat(), volumeUsd }
  curatedCache.set(key, entry)
  return entry
}

const topCards = () =>
  curatedCards(
    'top',
    MAJOR_MINTS.map((m) => [m, null] as const),
  )

/** Tokenized stocks (xStocks) found through CoinGecko search, most liquid first. */
async function stockCards() {
  const hit = curatedCache.get('stocks')
  if (hit && Date.now() - hit.at < 60_000) return hit
  const pools = await searchPools('xStock')
  const tokens = new Map((pools.value.included ?? []).map((t) => [t.id, t.attributes]))
  const reserve = (p: (typeof pools.value.data)[number]) => num(p.attributes.reserve_in_usd) ?? 0
  const data = [...pools.value.data]
    .filter((p) => {
      const t = tokens.get(p.relationships.base_token.data.id)
      return t ? isXStock(t.name, t.symbol) : false
    })
    .sort((a, b) => reserve(b) - reserve(a))
    .slice(0, 15)
  const volumeUsd = data.reduce((sum, p) => sum + (num(p.attributes.volume_usd?.h24) ?? 0), 0)
  const cards = await buildCards({ at: pools.at, value: { ...pools.value, data } })
  const entry = { at: Date.now(), cards, volumeUsd }
  curatedCache.set('stocks', entry)
  return entry
}

export const market = new Hono()

const SOLANA_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const SERVER_ALIASES: Record<string, string> = {
  bitcoin: 'WBTC',
  blaze: 'bSOL',
  btc: 'WBTC',
  dogwifhat: 'WIF',
  eth: 'WETH',
  ethereum: 'WETH',
  helium: 'HNT',
  jito: 'JitoSOL',
  jupiter: 'JUP',
  kamino: 'KMNO',
  marinade: 'mSOL',
  pudgy: 'PENGU',
  raydium: 'RAY',
  render: 'RENDER',
  sanctum: 'INF',
  solana: 'SOL',
  tether: 'USDT',
  wormhole: 'W',
}

function serverSearchScore(card: FeedCard, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase()
  const sym = card.symbol.trim().toLowerCase()
  const name = card.name.trim().toLowerCase()
  const mint = card.mint.trim().toLowerCase()
  const aliasTarget = SERVER_ALIASES[q]?.toLowerCase()

  let score = 0
  if (mint === q) score = 1000
  else if (sym === q || (aliasTarget && sym === aliasTarget)) score = 600
  else if (sym.startsWith(q)) score = 420
  else if (name.split(/\s+/).some((w) => w.startsWith(q))) score = 260
  else if (sym.includes(q)) score = 200
  else if (name.includes(q)) score = 150
  else score = 40

  const liqBoost = card.liquidityUsd && card.liquidityUsd > 0 ? Math.min(80, Math.log10(card.liquidityUsd + 1) * 11) : 0
  const safetyBoost = card.label === 'safe' ? 30 : card.label === 'danger' ? -25 : 0
  return score + liqBoost + safetyBoost
}

/** Elastic search by name, symbol, alias, or Solana mint address. Ranks exact/canonical matches + liquidity first. */
market.get('/search', async (c) => {
  const q = cleanSearch(c.req.query('q'))
  if (!q) return c.json({ cards: [], tab: 'top', updatedAt: new Date().toISOString() } satisfies FeedResponse)
  try {
    // 1. Direct Solana mint lookup for pasted contract addresses.
    if (SOLANA_MINT_RE.test(q)) {
      const pools = await tokenPools(q)
      const one = bestBasePool(pools.value, q)
      const cards = one ? await buildCards({ at: pools.at, value: one }) : []
      return c.json({
        cards,
        tab: 'top',
        updatedAt: new Date(pools.at).toISOString(),
      } satisfies FeedResponse)
    }

    // 2. Query CoinGecko (expanding common aliases like "solana" -> "SOL") + merge cached canonical tokens.
    const lookupTerm = SERVER_ALIASES[q.toLowerCase()] ?? q
    const [pools, top] = await Promise.all([
      searchPools(lookupTerm),
      topCards().catch(() => ({ at: Date.now(), cards: [] as FeedCard[], volumeUsd: 0 })),
    ])

    const reserve = (p: (typeof pools.value.data)[number]) => num(p.attributes.reserve_in_usd) ?? 0
    const data = [...pools.value.data].sort((a, b) => reserve(b) - reserve(a)).slice(0, 20)
    const remoteCards = await buildCards({ at: pools.at, value: { ...pools.value, data } })

    const qLow = q.toLowerCase()
    const matchingTop = top.cards.filter((card) => {
      const s = card.symbol.toLowerCase()
      const n = card.name.toLowerCase()
      const target = SERVER_ALIASES[qLow]?.toLowerCase()
      return s.includes(qLow) || n.includes(qLow) || (target !== undefined && s === target)
    })

    const dedup = new Map<string, FeedCard>()
    for (const card of [...matchingTop, ...remoteCards]) {
      const prev = dedup.get(card.mint)
      if (!prev || (card.liquidityUsd ?? 0) > (prev.liquidityUsd ?? 0)) dedup.set(card.mint, card)
    }

    const ranked = [...dedup.values()].sort((a, b) => serverSearchScore(b, q) - serverSearchScore(a, q)).slice(0, 14)

    return c.json({
      cards: ranked,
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
  const screener = parseScreenerQuery({
    maxLiqUsd: c.req.query('maxLiqUsd'),
    minChange1hPct: c.req.query('minChange1hPct'),
    minLiqUsd: c.req.query('minLiqUsd'),
    safety: c.req.query('safety'),
    sort: c.req.query('sort'),
  })
  if (isCategory(tab) || tab === 'stocks') {
    try {
      const { at, cards } = tab === 'stocks' ? await stockCards() : await curatedCards(tab, CATEGORIES[tab].tokens)
      return c.json({
        cards: applyScreenerFilter(cards, screener),
        tab,
        updatedAt: new Date(at).toISOString(),
      } satisfies FeedResponse)
    } catch (error) {
      console.error('category feed failed', error)
      return upstreamDown(c)
    }
  }
  if (tab !== 'top' && tab !== 'trending' && tab !== 'new' && tab !== 'smart') {
    return fail(c, 400, 'bad_tab', 'Unknown feed tab.')
  }

  if (tab === 'top') {
    try {
      const { at, cards } = await topCards()
      return c.json({
        cards: applyScreenerFilter(cards, screener),
        tab,
        updatedAt: new Date(at).toISOString(),
      } satisfies FeedResponse)
    } catch (error) {
      console.error('top feed failed', error)
      return upstreamDown(c)
    }
  }

  if (tab === 'smart') {
    try {
      const { at, cards } = await smartCards()
      return c.json({
        cards: applyScreenerFilter(cards, screener),
        tab,
        updatedAt: new Date(at).toISOString(),
      } satisfies FeedResponse)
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
    return c.json({
      cards: applyScreenerFilter(cards, screener),
      tab,
      updatedAt: new Date(pools.at).toISOString(),
    } satisfies FeedResponse)
  } catch (error) {
    console.error('feed failed', error)
    return upstreamDown(c)
  }
})

/**
 * The Explore list: every market category with its 24-hour volume. Volumes come from the same CoinGecko pools the
 * lists use (and Phoenix for perps); a category that fails to load shows no volume rather than a guess.
 */
let exploreCache: { at: number; value: ExploreResponse } | null = null
market.get('/explore', async (c) => {
  if (exploreCache && Date.now() - exploreCache.at < 10 * 60_000) return c.json(exploreCache.value)
  const vol = async (load: () => Promise<number>) => {
    try {
      return await load()
    } catch {
      return null
    }
  }
  const poolVolume = async (tab: 'trending' | 'new') =>
    (await feedPools(tab)).value.data.reduce((sum, p) => sum + (num(p.attributes.volume_usd?.h24) ?? 0), 0)
  const [top, memes, defi, staking, stables, stocks, trending, fresh, perps] = await Promise.all([
    vol(async () => (await topCards()).volumeUsd),
    vol(async () => (await curatedCards('memes', CATEGORIES.memes.tokens)).volumeUsd),
    vol(async () => (await curatedCards('defi', CATEGORIES.defi.tokens)).volumeUsd),
    vol(async () => (await curatedCards('staking', CATEGORIES.staking.tokens)).volumeUsd),
    vol(async () => (await curatedCards('stables', CATEGORIES.stables.tokens)).volumeUsd),
    vol(async () => (await stockCards()).volumeUsd),
    vol(() => poolVolume('trending')),
    vol(() => poolVolume('new')),
    vol(async () => (await perpMarkets()).reduce((sum, m) => sum + m.volume24hUsd, 0)),
  ])
  const item = (id: ExploreItem['id'], label: string, volume24hUsd: number | null): ExploreItem => ({
    id,
    label,
    volume24hUsd,
  })
  const value: ExploreResponse = {
    groups: [
      {
        items: [
          item('top', 'Top tokens', top),
          item('memes', CATEGORIES.memes.label, memes),
          item('defi', CATEGORIES.defi.label, defi),
          item('staking', CATEGORIES.staking.label, staking),
          item('stables', CATEGORIES.stables.label, stables),
        ],
        title: 'Crypto',
      },
      { items: [item('stocks', 'Tokenized stocks', stocks)], title: 'Stocks' },
      {
        items: [
          item('trending', 'Trending', trending),
          item('new', 'New pools', fresh),
          item('smart', 'Smart money', null),
          item('perps', 'Perps on Phoenix', perps),
        ],
        title: 'Other',
      },
    ],
    updatedAt: new Date().toISOString(),
  }
  exploreCache = { at: Date.now(), value }
  return c.json(value)
})
