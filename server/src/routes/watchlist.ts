import { Hono } from 'hono'

import type { FeedCard, WatchlistResponse } from '../api-types'
import { fail } from '../http'
import { multiTokens, tokenPools } from '../services/coingecko/rest'
import { assess, num } from '../services/token-safety'
import { getWatchlist, mergeMints, sanitizeMints, setWatchlist } from '../services/watchlist-store'
import { walletFromRequest } from './auth'

export const watchlist = new Hono()

async function hydrateCards(mints: string[]): Promise<FeedCard[]> {
  if (mints.length === 0) return []
  const limited = mints.slice(0, 50)
  const priceMap = await multiTokens(limited).catch(
    () => new Map<string, { name: string; priceUsd: number | null; symbol: string }>(),
  )

  const cards = await Promise.all(
    limited.map(async (mint): Promise<FeedCard | null> => {
      try {
        const pools = await tokenPools(mint)
        const best = [...pools.value.data].sort(
          (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
        )[0]
        const tok = pools.value.included?.find((t) => t.type === 'token' && t.attributes.address === mint)?.attributes
        if (best) {
          const { input, result } = assess({ info: null, mint, pool: best.attributes, poolFetchedAt: pools.at })
          const fallback = priceMap.get(mint)
          const symbol =
            tok?.symbol ?? fallback?.symbol ?? best.attributes.name.split('/')[0]?.trim() ?? mint.slice(0, 4)
          const name = tok?.name ?? fallback?.name ?? symbol
          return {
            change1hPct: num(best.attributes.price_change_percentage.h1),
            context: 'Watchlist',
            imageUrl: tok?.image_url ?? null,
            label: result.label,
            liquidityUsd: input.liquidityUsd,
            mint,
            name,
            poolAddress: best.attributes.address,
            priceUsd: best.attributes.base_token_price_usd ?? (fallback?.priceUsd ? String(fallback.priceUsd) : '0'),
            reason: result.reason,
            score: result.score,
            seeker: mint === 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
            symbol,
          }
        }
      } catch {
        // Fall through to multiTokens snapshot below.
      }
      const fallback = priceMap.get(mint)
      if (!fallback || fallback.priceUsd === null) return null
      return {
        change1hPct: null,
        context: 'Watchlist',
        imageUrl: null,
        label: 'unknown',
        liquidityUsd: null,
        mint,
        name: fallback.name || fallback.symbol,
        poolAddress: '',
        priceUsd: String(fallback.priceUsd),
        reason: null,
        score: null,
        seeker: mint === 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3',
        symbol: fallback.symbol || mint.slice(0, 4),
      }
    }),
  )

  return cards.filter((c): c is FeedCard => c !== null)
}

watchlist.get('/watchlist', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Sign in to sync your watchlist.')
  const mints = getWatchlist(user)
  const includeCards = c.req.query('cards') === '1'
  const cards = includeCards ? await hydrateCards(mints) : undefined
  return c.json({ ...(cards ? { cards } : {}), mints } satisfies WatchlistResponse)
})

watchlist.put('/watchlist', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Sign in to sync your watchlist.')
  const body = (await c.req.json().catch(() => null)) as { merge?: unknown; mints?: unknown } | null
  if (!body || !Array.isArray(body.mints)) return fail(c, 400, 'bad_request', 'Provide a list of mints.')
  const next = body.merge ? mergeMints(getWatchlist(user), sanitizeMints(body.mints)) : sanitizeMints(body.mints)
  const saved = setWatchlist(user, next)
  return c.json({ mints: saved } satisfies WatchlistResponse)
})

/** Public batch hydration so even local-only watchlists show live prices & 1h change. */
watchlist.get('/watchlist/cards', async (c) => {
  const raw = (c.req.query('mints') ?? '').split(',').filter(Boolean)
  const mints = sanitizeMints(raw)
  const cards = await hydrateCards(mints)
  return c.json({ cards, mints } satisfies WatchlistResponse)
})
