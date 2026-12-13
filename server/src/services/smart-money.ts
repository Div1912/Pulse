import type { HeldToken, SmartMoneyResponse } from '../api-types'
import { countHolders, rankWallets, type TokenTraders } from '../rules/smart-wallets'
import { topTraders, trendingPools } from './coingecko/rest'
import { num } from './token-safety'

/** Eligibility (D-09): liquidity ≥ $100k and 24 h volume ≥ $50k. */
const MIN_LIQUIDITY = 100_000
const MIN_VOLUME_24H = 50_000
const MAX_TOKENS = 10
const CACHE_MS = 15 * 60_000

let cache: { at: number; value: SmartMoneyResponse } | null = null
let inflight: Promise<SmartMoneyResponse> | null = null

async function build(): Promise<SmartMoneyResponse> {
  const pools = await trendingPools()
  const tokens = new Map(
    (pools.value.included ?? []).filter((t) => t.type === 'token').map((t) => [t.id, t.attributes]),
  )

  const picked: { mint: string; priceUsd: string | null; symbol: string; name: string; imageUrl: string | null }[] = []
  for (const pool of pools.value.data) {
    const token = tokens.get(pool.relationships.base_token.data.id)
    if (!token || picked.some((p) => p.mint === token.address)) continue
    if ((num(pool.attributes.reserve_in_usd) ?? 0) < MIN_LIQUIDITY) continue
    if ((num(pool.attributes.volume_usd?.h24) ?? 0) < MIN_VOLUME_24H) continue
    picked.push({
      imageUrl: token.image_url,
      mint: token.address,
      name: token.name,
      priceUsd: pool.attributes.base_token_price_usd,
      symbol: token.symbol,
    })
    if (picked.length === MAX_TOKENS) break
  }

  const results = await Promise.all(
    picked.map(async (token): Promise<TokenTraders | null> => {
      try {
        const res = await topTraders(token.mint)
        return {
          mint: token.mint,
          traders: res.value.data.attributes.traders.map((t) => ({
            address: t.address,
            balance: t.token_balance,
            label: t.label ?? t.name ?? null,
            realizedPnlUsd: num(t.realized_pnl_usd),
          })),
        }
      } catch {
        // Not every token has trader data (stablecoins, very old tokens); skip it.
        return null
      }
    }),
  )
  const checked = results.filter((r): r is TokenTraders => r !== null)

  const wallets = rankWallets(checked)
  const holders = countHolders(checked, wallets)
  const heldTokens: HeldToken[] = picked
    .filter((t) => holders.has(t.mint))
    .map((t) => ({ ...t, smartHolders: holders.get(t.mint) ?? 0 }))
    .sort((a, b) => b.smartHolders - a.smartHolders)

  return { heldTokens, tokensChecked: checked.length, updatedAt: new Date().toISOString(), wallets }
}

export async function getSmartMoney(): Promise<SmartMoneyResponse> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value
  inflight ??= build()
    .then((value) => {
      cache = { at: Date.now(), value }
      return value
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}
