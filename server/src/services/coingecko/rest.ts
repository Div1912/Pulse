import { env } from '../../env'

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
  if (!response.ok) throw new CoinGeckoError(response.status, `CoinGecko ${response.status} for ${path.split('?')[0]}`)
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
}

export interface PoolsResponse {
  data: { id: string; attributes: PoolAttributes; relationships: { base_token: { data: { id: string } } } }[]
  included?: {
    id: string
    type: string
    attributes: { address: string; name: string; symbol: string; image_url: string | null }
  }[]
}

export interface TokenInfoResponse {
  data: {
    attributes: {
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

export function trendingPools() {
  return poolsCache.get('trending', () =>
    cg<PoolsResponse>('/onchain/networks/solana/trending_pools?include=base_token&duration=1h&page=1'),
  )
}

export function newPools() {
  return poolsCache.get('new', () => cg<PoolsResponse>('/onchain/networks/solana/new_pools?include=base_token&page=1'))
}

export function tokenInfo(mint: string) {
  return infoCache.get(mint, () => cg<TokenInfoResponse>(`/onchain/networks/solana/tokens/${mint}/info`))
}
