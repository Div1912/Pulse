import { Hono } from 'hono'

import { fail, upstreamDown } from '../http'

import type {
  ChartRange,
  ChartResponse,
  ResolveLinkResponse,
  TokenDetail,
  TokenImagesResponse,
  TokenTradesResponse,
} from '../api-types'
import { buildChecklist } from '../rules/checklist'
import { parseSolanaLink } from '../rules/link-parse'
import { buildTokenLinks } from '../rules/token-links'
import { mapTokenTrades } from '../rules/token-trades'
import { poolOhlcv, searchPools, tokenInfo, tokenPools, tokenTrades } from '../services/coingecko/rest'
import { pickMainPool } from '../rules/main-pool'
import { smartWalletAddressesNow } from '../services/smart-money'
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
  const best = pickMainPool(pools.value.data, mint)
  return best ? { at: pools.at, pool: best.attributes } : null
}

export const tokens = new Hono()

/** Resolves DexScreener pair or token IDs (including lowercase browser URLs!) via DexScreener's public API. */
async function resolveViaDexScreener(
  id: string,
): Promise<{ mint: string; name: string; poolAddress: string | null; symbol: string } | null> {
  interface DsPair {
    chainId?: string
    pairAddress?: string
    baseToken?: { address?: string; name?: string; symbol?: string }
    liquidity?: { usd?: number }
  }
  const endpoints = [
    `https://api.dexscreener.com/latest/dex/pairs/solana/${encodeURIComponent(id)}`,
    `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(id)}`,
  ]
  for (const url of endpoints) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(5_000) })
      if (!res.ok) continue
      const json = (await res.json()) as { pair?: DsPair | null; pairs?: DsPair[] | null }
      const list = [...(json.pairs ?? []), ...(json.pair ? [json.pair] : [])].filter(
        (p) => p && p.chainId === 'solana' && p.baseToken?.address,
      )
      list.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))
      const best = list[0]
      if (best?.baseToken?.address) {
        return {
          mint: best.baseToken.address,
          name: best.baseToken.name ?? best.baseToken.symbol ?? best.baseToken.address.slice(0, 6),
          poolAddress: best.pairAddress ?? null,
          symbol: best.baseToken.symbol ?? best.baseToken.address.slice(0, 6),
        }
      }
    } catch {
      // Try next endpoint / CoinGecko fallback.
    }
  }
  return null
}

/** Resolve a DexScreener / Birdeye / pump.fun / jup.ag / Solscan / X link or raw CA into a Solana token mint (R5). */
tokens.post('/resolve', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { input?: unknown } | null
  const raw = typeof body?.input === 'string' ? body.input.trim() : ''
  const parsed = parseSolanaLink(raw)
  if (parsed.kind === 'unknown') {
    return fail(c, 400, 'unknown_link', parsed.reason)
  }

  try {
    if (parsed.kind === 'pool' && parsed.source === 'dexscreener') {
      const ds = await resolveViaDexScreener(parsed.pool)
      if (ds) {
        return c.json({
          mint: ds.mint,
          name: ds.name,
          poolAddress: ds.poolAddress,
          source: parsed.source,
          symbol: ds.symbol,
        } satisfies ResolveLinkResponse)
      }
    }

    if (parsed.kind === 'mint') {
      const pools = await tokenPools(parsed.mint).catch(() => null)
      const best = pools ? pickMainPool(pools.value.data, parsed.mint) : null
      const tok = pools?.value.included?.find(
        (t) => t.type === 'token' && t.attributes.address === parsed.mint,
      )?.attributes
      const info = tok ? null : await tokenInfo(parsed.mint).catch(() => null)
      const symbol =
        tok?.symbol ??
        info?.value.data.attributes.symbol ??
        best?.attributes.name.split('/')[0]?.trim() ??
        parsed.mint.slice(0, 6)
      const name = tok?.name ?? info?.value.data.attributes.name ?? best?.attributes.name ?? symbol
      return c.json({
        mint: parsed.mint,
        name,
        poolAddress: best?.attributes.address ?? null,
        source: parsed.source,
        symbol,
      } satisfies ResolveLinkResponse)
    }

    const query = parsed.kind === 'pool' ? parsed.pool : parsed.symbol
    const found = await searchPools(query)
    const tokMap = new Map(
      (found.value.included ?? []).filter((t) => t.type === 'token').map((t) => [t.id, t.attributes]),
    )
    const ranked = found.value.data
      .map((p) => ({ pool: p.attributes, tok: tokMap.get(p.relationships.base_token.data.id) }))
      .filter((x) => Boolean(x.tok))
      .sort((a, b) => {
        if (parsed.kind === 'pool') {
          const aExact = a.pool.address === parsed.pool ? 1 : 0
          const bExact = b.pool.address === parsed.pool ? 1 : 0
          if (aExact !== bExact) return bExact - aExact
        }
        return (num(b.pool.reserve_in_usd) ?? 0) - (num(a.pool.reserve_in_usd) ?? 0)
      })
    const best = ranked[0]
    if (!best?.tok) {
      // Fallback: DexScreener/Axiom links sometimes put the mint directly in the URL path instead of the pool.
      if (parsed.kind === 'pool') {
        const dsFallback = await resolveViaDexScreener(parsed.pool)
        if (dsFallback) {
          return c.json({
            mint: dsFallback.mint,
            name: dsFallback.name,
            poolAddress: dsFallback.poolAddress,
            source: parsed.source,
            symbol: dsFallback.symbol,
          } satisfies ResolveLinkResponse)
        }
        const direct = await tokenPools(parsed.pool).catch(() => null)
        const directMain = direct ? pickMainPool(direct.value.data, parsed.pool) : null
        if (directMain && direct) {
          const tok = direct.value.included?.find(
            (t) => t.type === 'token' && t.attributes.address === parsed.pool,
          )?.attributes
          return c.json({
            mint: parsed.pool,
            name: tok?.name ?? directMain.attributes.name,
            poolAddress: directMain.attributes.address,
            source: parsed.source,
            symbol: tok?.symbol ?? directMain.attributes.name.split('/')[0]?.trim() ?? parsed.pool.slice(0, 6),
          } satisfies ResolveLinkResponse)
        }
      }
      return fail(c, 404, 'not_found', 'Could not resolve a Solana token from that link.')
    }
    return c.json({
      mint: best.tok.address,
      name: best.tok.name,
      poolAddress: best.pool.address,
      source: parsed.source,
      symbol: best.tok.symbol,
    } satisfies ResolveLinkResponse)
  } catch (error) {
    console.error('resolve link failed', error)
    return upstreamDown(c)
  }
})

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
      links: buildTokenLinks(mint, attrs),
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

/** Recent token trades feed with smart-wallet markers (R3, 10s response cache). */
const tokenTradesViewCache = new Map<string, { at: number; value: TokenTradesResponse }>()

tokens.get('/tokens/:mint/trades', async (c) => {
  const mint = c.req.param('mint')
  if (!MINT.test(mint)) return fail(c, 400, 'bad_mint', 'That is not a valid token address.')
  const hit = tokenTradesViewCache.get(mint)
  if (hit && Date.now() - hit.at < 10_000) return c.json(hit.value)
  try {
    const res = await tokenTrades(mint)
    const value: TokenTradesResponse = {
      mint,
      trades: mapTokenTrades(res.value.data, smartWalletAddressesNow()),
      updatedAt: new Date(res.at).toISOString(),
    }
    tokenTradesViewCache.set(mint, { at: Date.now(), value })
    return c.json(value)
  } catch (error) {
    console.error('token trades failed', error)
    return upstreamDown(c)
  }
})
