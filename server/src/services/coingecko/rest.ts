import { megafilterQuery } from '../../rules/feed-filter'
import { env } from '../../env'
import { baseSymbol, pickLogos, type CoinRow } from '../../rules/logos'

/** Small TTL cache with in-flight de-duplication, so concurrent requests share one CoinGecko call. */
class TtlCache<T> {
  private readonly store = new Map<string, { at: number; value: T }>()
  private readonly inflight = new Map<string, Promise<{ at: number; value: T }>>()

  constructor(private readonly ttlMs: number) {}

  async get(key: string, load: () => Promise<T>): Promise<{ at: number; value: T }> {
    const hit = this.store.get(key)
    if (hit && Date.now() - hit.at < this.ttlMs) return hit
    const pending = this.inflight.get(key)
    if (pending) return pending
    const promise = load()
      .then((value) => {
        const entry = { at: Date.now(), value }
        this.store.set(key, entry)
        return entry
      })
      .finally(() => this.inflight.delete(key))
    this.inflight.set(key, promise)
    return promise
  }
}

export class CoinGeckoError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function cg<T>(path: string): Promise<T> {
  const response = await fetch(`${env.coingeckoBase}${path}`, {
    headers: { accept: 'application/json', [env.coingeckoHeader]: env.coingeckoKey },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) {
    const body = (await response.text().catch(() => '')).slice(0, 160)
    throw new CoinGeckoError(response.status, `CoinGecko ${response.status} for ${path.split('?')[0]} ${body}`.trim())
  }
  return (await response.json()) as T
}

// ---- Response shapes (field names verified against docs.coingecko.com) ----

export interface PoolAttributes {
  address: string
  name: string
  base_token_price_usd: string | null
  price_change_percentage: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', string>>
  reserve_in_usd: string | null
  transactions: Partial<
    Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', { buys: number; sells: number; buyers: number; sellers: number }>
  >
  pool_created_at: string | null
  fdv_usd?: string | null
  market_cap_usd?: string | null
  volume_usd?: Partial<Record<'m5' | 'm15' | 'm30' | 'h1' | 'h6' | 'h24', string>>
}

export interface PoolsResponse {
  data: { id: string; attributes: PoolAttributes; relationships: { base_token: { data: { id: string } } } }[]
  included?: {
    id: string
    type: string
    attributes: { address: string; name: string; symbol: string; image_url: string | null }
  }[]
}

export interface OhlcvResponse {
  data: { attributes: { ohlcv_list: [number, number, number, number, number, number][] } }
}

export interface WalletBalancesResponse {
  data: {
    attributes: {
      total_value_usd: string | null
      balances: {
        address: string
        token_type: 'native' | 'spl' | 'erc20'
        name: string
        symbol: string
        balance: string | null
        price_usd: string | null
        value_usd: string | null
        h24_price_change_percentage: string | null
      }[]
    }
  }
}

export interface TopTradersResponse {
  data: {
    attributes: {
      traders: {
        address: string
        name: string | null
        label: string | null
        realized_pnl_usd: string | null
        unrealized_pnl_usd: string | null
        token_balance: string | null
        total_buy_usd: string | null
        total_sell_usd: string | null
      }[]
    }
  }
}

export interface TokenTradesResponse {
  data: {
    attributes: {
      tx_hash: string
      tx_from_address: string
      kind: 'buy' | 'sell'
      volume_in_usd: string | null
      price_from_in_usd: string | null
      price_to_in_usd: string | null
      from_token_address: string
      to_token_address: string
      block_timestamp: string
    }
  }[]
}

export interface WalletTradesResponse {
  data: {
    attributes: {
      block_timestamp: string
      from_token_address: string
      to_token_address: string
      from_token_amount: string | null
      to_token_amount: string | null
      volume_in_usd: string | null
      is_anomalous?: boolean
    }
  }[]
  meta?: { next_cursor?: string | null }
}

export interface TokenInfoResponse {
  data: {
    attributes: {
      name?: string
      symbol?: string
      image_url?: string | null
      websites?: string[] | null
      twitter_handle?: string | null
      telegram_handle?: string | null
      gt_score: number | null
      holders: { count: number | null; distribution_percentage: { top_10: string | null } | null } | null
      mint_authority: string | null
      freeze_authority: string | null
      is_honeypot: boolean | string | null
    }
  }
}

const poolsCache = new TtlCache<PoolsResponse>(60_000)
const infoCache = new TtlCache<TokenInfoResponse>(5 * 60_000)
const tokenPoolsCache = new TtlCache<PoolsResponse>(60_000)
const fxCache = new TtlCache<{ 'usd-coin'?: { inr?: number } }>(5 * 60_000)
const solCache = new TtlCache<{ solana?: { usd?: number; usd_24h_change?: number } }>(30_000)
// 25 s so the 30 s followed-wallet poll always reads fresh trades.
const tradesCache = new TtlCache<TokenTradesResponse>(25_000)
const walletTradesCache = new TtlCache<WalletTradesResponse['data']>(30 * 60_000)
const tradersCache = new TtlCache<TopTradersResponse>(15 * 60_000)
const balancesCache = new TtlCache<WalletBalancesResponse>(60_000)
const ohlcvCache = new TtlCache<OhlcvResponse>(30_000)
const liveOhlcvCache = new TtlCache<OhlcvResponse>(5_000)

export function trendingPools() {
  return poolsCache.get('trending', () =>
    cg<PoolsResponse>('/onchain/networks/solana/trending_pools?include=base_token&duration=1h&page=1'),
  )
}

export function newPools() {
  return poolsCache.get('new', () => cg<PoolsResponse>('/onchain/networks/solana/new_pools?include=base_token&page=1'))
}

/**
 * Feed pools through the megafilter (Analyst plan and up). If the plan does not include it, or it fails, the plain
 * trending / new lists are used so the feed still loads. `filtered` says which one answered.
 */
export async function feedPools(tab: 'trending' | 'new') {
  // After a failure, wait 10 min before trying the megafilter again, so a plan without it costs no extra calls.
  if (Date.now() < megafilterRetryAt) {
    return { ...(await (tab === 'trending' ? trendingPools() : newPools())), filtered: false }
  }
  try {
    const res = await poolsCache.get(`mega:${tab}`, () => cg<PoolsResponse>(megafilterQuery(tab)))
    return { ...res, filtered: true }
  } catch (error) {
    if (!megafilterWarned) console.error('megafilter unavailable, using plain lists', String(error))
    megafilterWarned = true
    megafilterRetryAt = Date.now() + 10 * 60_000
    return { ...(await (tab === 'trending' ? trendingPools() : newPools())), filtered: false }
  }
}
let megafilterWarned = false
let megafilterRetryAt = 0

const searchCache = new TtlCache<PoolsResponse>(60_000)

/** Search Solana pools by token name, symbol or address (CoinGecko onchain search). */
export function searchPools(query: string) {
  return searchCache.get(query.toLowerCase(), () =>
    cg<PoolsResponse>(
      `/onchain/search/pools?query=${encodeURIComponent(query)}&network=solana&include=base_token&page=1`,
    ),
  )
}

export function tokenInfo(mint: string) {
  return infoCache.get(mint, () => cg<TokenInfoResponse>(`/onchain/networks/solana/tokens/${mint}/info`))
}

/** Pools of a token; the caller picks the one with the most liquidity. */
export function tokenPools(mint: string) {
  return tokenPoolsCache.get(mint, () =>
    cg<PoolsResponse>(`/onchain/networks/solana/tokens/${mint}/pools?include=base_token&page=1`),
  )
}

export function poolOhlcv(pool: string, timeframe: 'minute' | 'hour' | 'day', aggregate: number, limit: number) {
  const key = `${pool}:${timeframe}:${aggregate}:${limit}`
  return ohlcvCache.get(key, () =>
    cg<OhlcvResponse>(
      `/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}&currency=usd`,
    ),
  )
}

/**
 * One page of 1-minute candles older than `beforeSec` (unix seconds). `limit` is at most 1000. Minutes without trades
 * are not returned. Not cached: every call is a different window.
 */
export function poolMinuteCandlesBefore(pool: string, beforeSec: number, limit: number) {
  const n = Math.max(1, Math.min(1000, Math.floor(limit)))
  return cg<OhlcvResponse>(
    `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=1&limit=${n}&before_timestamp=${Math.floor(beforeSec)}&currency=usd`,
  )
}

export interface WalletPnlResponse {
  data: {
    attributes: {
      total_realized_pnl_usd: string | number | null
      total_unrealized_pnl_usd: string | number | null
      token_stats: {
        network: string
        address: string
        realized_pnl_usd: string | number | null
        unrealized_pnl_usd: string | number | null
      }[]
    }
  }
}

const pnlCache = new TtlCache<WalletPnlResponse>(60_000)

/** All-time profit of a wallet on Solana, per token too (Analyst plan and up). */
export function walletPnl(address: string) {
  return pnlCache.get(address, () =>
    cg<WalletPnlResponse>(`/onchain/wallets/${address}/pnl?networks=solana&per_page=300`),
  )
}

/** Holdings worth at least a cent. Needs a plan that includes the wallet endpoints (Analyst and above). */
export function walletBalances(address: string) {
  return balancesCache.get(address, () =>
    cg<WalletBalancesResponse>(
      `/onchain/wallets/${address}/balances?networks=solana&value_usd_min=0.01&sort=value_usd_desc&per_page=50`,
    ),
  )
}

/** Beta endpoint, Analyst plan and above. Not available for stablecoins, wrapped SOL, or tokens older than Sep 2023. */
export function topTraders(mint: string) {
  return tradersCache.get(mint, () =>
    cg<TopTradersResponse>(
      `/onchain/networks/solana/tokens/${mint}/top_traders?traders=10&sort=realized_pnl_usd_desc&include_address_label=true`,
    ),
  )
}

/** Last 300 trades of the past 24 h across all pools of a token (Analyst plan and above). */
export function tokenTrades(mint: string) {
  return tradesCache.get(mint, () => cg<TokenTradesResponse>(`/onchain/networks/solana/tokens/${mint}/trades`))
}

/**
 * A wallet's Solana trades over the last 30 days (the endpoint's longest window), up to 600, cached 30 min. Analyst
 * plan and above.
 */
export function walletTrades30d(address: string) {
  return walletTradesCache.get(address, async () => {
    const to = Math.floor(Date.now() / 1000)
    const from = to - 30 * 86_400
    const out: WalletTradesResponse['data'] = []
    let cursor: string | null | undefined
    for (let page = 0; page < 2; page++) {
      const res = await cg<WalletTradesResponse>(
        `/onchain/networks/solana/wallets/${address}/trades?from=${from}&to=${to}&per_page=300${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      )
      out.push(...res.data)
      cursor = res.meta?.next_cursor
      if (!cursor) break
    }
    return out
  })
}

/** Rupees per USDC (≈ per US dollar), refreshed every 5 min (PRODUCT §7.8). */
export function inrPerUsdc() {
  return fxCache.get('inr', () => cg('/simple/price?ids=usd-coin&vs_currencies=inr'))
}

/** SOL in US dollars, cached 30 s; turns a dollar amount into lamports when someone pays or is paid in SOL. */
export function solPriceUsd() {
  return solCache.get('sol', () => cg('/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true'))
}

/** Minute candles for a live chart: cached only 5 s so the forming candle keeps moving. */
export function poolOhlcvLive(pool: string, aggregate: 1 | 5, limit: number) {
  return liveOhlcvCache.get(`${pool}:${aggregate}:${limit}`, () =>
    cg<OhlcvResponse>(
      `/onchain/networks/solana/pools/${pool}/ohlcv/minute?aggregate=${aggregate}&limit=${limit}&currency=usd`,
    ),
  )
}

const logoCache = new TtlCache<Record<string, string | null>>(60 * 60_000)

interface MultiTokensResponse {
  data?: {
    attributes?: {
      address?: string
      name?: string
      price_usd?: string | null
      symbol?: string
    }
  }[]
}

const multiTokensCache = new TtlCache<Map<string, { name: string; priceUsd: number | null; symbol: string }>>(30_000)

/**
 * Batch lookup of Solana token name, symbol, and USD price from CoinGecko Onchain API (up to 30 mints per call).
 * Used to enrich live RPC token accounts that CoinGecko's wallet indexer has not picked up yet. Never throws.
 */
export async function multiTokens(
  mints: string[],
): Promise<Map<string, { name: string; priceUsd: number | null; symbol: string }>> {
  const unique = [...new Set(mints)].sort()
  if (unique.length === 0) return new Map()
  const out = new Map<string, { name: string; priceUsd: number | null; symbol: string }>()
  for (let i = 0; i < unique.length; i += 30) {
    const batch = unique.slice(i, i + 30)
    const key = batch.join(',')
    try {
      const hit = await multiTokensCache.get(key, async () => {
        const res = await cg<MultiTokensResponse>(
          `/onchain/networks/solana/tokens/multi/${encodeURIComponent(batch.join(','))}`,
        )
        const map = new Map<string, { name: string; priceUsd: number | null; symbol: string }>()
        for (const row of res.data ?? []) {
          const a = row.attributes
          if (!a?.address || !a.symbol) continue
          const parsed =
            a.price_usd !== null && a.price_usd !== undefined && a.price_usd !== '' ? Number(a.price_usd) : null
          map.set(a.address, {
            name: a.name ?? a.symbol,
            priceUsd: parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
            symbol: a.symbol,
          })
        }
        return map
      })
      for (const [mint, meta] of hit.value) out.set(mint, meta)
    } catch (error) {
      console.error('multiTokens failed', String(error))
    }
  }
  return out
}

/** CoinGecko logos for perp symbols (cached an hour). Never throws: a failed batch leaves its logos null. */
export async function perpLogos(symbols: string[]): Promise<Record<string, string | null>> {
  const wanted = [...new Set(symbols)].sort()
  if (wanted.length === 0) return {}
  const hit = await logoCache.get(wanted.join(','), async () => {
    const out: Record<string, string | null> = Object.fromEntries(wanted.map((s) => [s, null]))
    // Small batches, and only plain tickers: one odd symbol must not sink the rest.
    const usable = wanted.filter((s) => /^[a-z0-9]{1,15}$/.test(baseSymbol(s)))
    for (let i = 0; i < usable.length; i += 20) {
      const batch = usable.slice(i, i + 20)
      const bases = [...new Set(batch.map(baseSymbol))].join(',')
      try {
        const rows = await cg<CoinRow[]>(
          `/coins/markets?vs_currency=usd&symbols=${encodeURIComponent(bases)}&per_page=250`,
        )
        Object.assign(out, pickLogos(batch, rows))
      } catch (error) {
        console.error('perp logos failed for', bases, String(error))
      }
    }
    return out
  })
  const missing = wanted.filter((sym) => !hit.value[sym])
  if (missing.length > 0) console.warn('perp logos: no CoinGecko logo for', missing.join(', '))
  return hit.value
}
