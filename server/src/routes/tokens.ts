import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type { ChartRange, ChartResponse, TokenDetail, TokenImagesResponse } from '../api-types'
import { buildChecklist } from '../rules/checklist'
import { poolOhlcv, tokenInfo, tokenPools } from '../services/coingecko/rest'
import { assess, num } from '../services/token-safety'

// Solana mints are base58, 32–44 characters.
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const RANGES: Record<ChartRange, { aggregate: number; limit: number; timeframe: 'minute' | 'hour' }> = {
  '1h': { aggregate: 1, limit: 60, timeframe: 'minute' },
  '4h': { aggregate: 5, limit: 48, timeframe: 'minute' },
  '1d': { aggregate: 15, limit: 96, timeframe: 'minute' },
  '7d': { aggregate: 1, limit: 168, timeframe: 'hour' },
  '30d': { aggregate: 4, limit: 180, timeframe: 'hour' },
}

async function mainPool(mint: string) {
  const pools = await tokenPools(mint)
  // The pool with the most liquidity is the one we price against.
  const best = [...pools.value.data].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0]
  return best ? { at: pools.at, pool: best.attributes } : null
}

export const tokens = new Hono()

/** Logos for up to 20 tokens from CoinGecko token info (cached 5 min). A token without one maps to null. */
tokens.get('/tokens/images', async (c) => {
  const mints = [...new Set((c.req.query('mints') ?? '').split(',').filter((m) => MINT.test(m)))].slice(0, 20)
  const pairs = await Promise.all(
    mints.map(async (mint) => {
      try {
        return [mint, (await tokenInfo(mint)).value.data.attributes.image_url ?? null] as const
      } catch {
        return [mint, null] as const
      }
    }),
  )
  return c.json({ images: Object.fromEntries(pairs) } satisfies TokenImagesResponse)
})

tokens.get('/tokens/:mint', async (c) => {
  const mint = c.req.param('mint')
  if (!MINT.test(mint)) return fail(c, 400, 'bad_mint', 'That is not a valid token address.')

  try {
    const main = await mainPool(mint)
    if (!main) return fail(c, 404, 'not_found', 'No market found for this token.')
    const info = await tokenInfo(mint).catch(() => null)
    const { input, result } = assess({ info, mint, pool: main.pool, poolFetchedAt: main.at })
    const attrs = info?.value.data.attributes

    const detail: TokenDetail = {
      change1hPct: num(main.pool.price_change_percentage.h1),
      change24hPct: num(main.pool.price_change_percentage.h24),
      checklist: buildChecklist(input),
      fdvUsd: num(main.pool.fdv_usd),
      holders: attrs?.holders?.count ?? null,
      imageUrl: attrs?.image_url ?? null,
      label: result.label,
      liquidityUsd: input.liquidityUsd,
      mint,
      name: attrs?.name ?? main.pool.name,
      poolAddress: main.pool.address,
      priceUsd: main.pool.base_token_price_usd,
      reason: result.reason,
      score: result.score,
      symbol: attrs?.symbol ?? main.pool.name.split('/')[0]?.trim() ?? '',
      top10Pct: input.top10Pct,
      updatedAt: new Date(main.at).toISOString(),
      volume24hUsd: num(main.pool.volume_usd?.h24),
    }
    return c.json(detail)
  } catch (error) {
    console.error('token failed', error)
    return upstreamDown(c)
  }
})

tokens.get('/tokens/:mint/ohlcv', async (c) => {
  const mint = c.req.param('mint')
  const range = (c.req.query('tf') ?? '1h') as ChartRange
  if (!MINT.test(mint)) return fail(c, 400, 'bad_mint', 'That is not a valid token address.')
  const spec = RANGES[range]
  if (!spec) return fail(c, 400, 'bad_range', 'Unknown chart range.')

  try {
    const main = await mainPool(mint)
    if (!main) return fail(c, 404, 'not_found', 'No market found for this token.')
    const ohlcv = await poolOhlcv(main.pool.address, spec.timeframe, spec.aggregate, spec.limit)
    // CoinGecko returns newest first; charts want oldest first.
    const candles = [...ohlcv.value.data.attributes.ohlcv_list].reverse()
    return c.json({ candles, range, updatedAt: new Date(ohlcv.at).toISOString() } satisfies ChartResponse)
  } catch (error) {
    console.error('ohlcv failed', error)
    return upstreamDown(c)
  }
})
