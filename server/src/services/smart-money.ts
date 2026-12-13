import type { HeldToken, SmartBuy, SmartMoneyResponse } from '../api-types'
import { averageBuyPrice, latePct, type Trade } from '../rules/late'
import { countHolders, rankWallets, type TokenTraders } from '../rules/smart-wallets'
import { tokenInfo, tokenTrades, topTraders, trendingPools, type PoolAttributes } from './coingecko/rest'
import { assess, num } from './token-safety'

/** Eligibility (D-09): liquidity ≥ $100k and 24 h volume ≥ $50k. */
const MIN_LIQUIDITY = 100_000
const MIN_VOLUME_24H = 50_000
const MAX_TOKENS = 10
const CACHE_MS = 15 * 60_000

let cache: { at: number; value: Ranking } | null = null
let inflight: Promise<Ranking> | null = null

async function build(): Promise<Ranking> {
  const pools = await trendingPools()
  const tokens = new Map(
    (pools.value.included ?? []).filter((t) => t.type === 'token').map((t) => [t.id, t.attributes]),
  )

  const picked: {
    mint: string
    priceUsd: string | null
    symbol: string
    name: string
    imageUrl: string | null
    pool: PoolAttributes
  }[] = []
  for (const pool of pools.value.data) {
    const token = tokens.get(pool.relationships.base_token.data.id)
    if (!token || picked.some((p) => p.mint === token.address)) continue
    if ((num(pool.attributes.reserve_in_usd) ?? 0) < MIN_LIQUIDITY) continue
    if ((num(pool.attributes.volume_usd?.h24) ?? 0) < MIN_VOLUME_24H) continue
    picked.push({
      imageUrl: token.image_url,
      mint: token.address,
      name: token.name,
      pool: pool.attributes,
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
  const heldTokens: HeldToken[] = await Promise.all(
    picked
      .filter((t) => holders.has(t.mint))
      .map(async (t) => {
        const info = await tokenInfo(t.mint).catch(() => null)
        const { result } = assess({ info, mint: t.mint, pool: t.pool, poolFetchedAt: pools.at })
        return {
          imageUrl: t.imageUrl,
          label: result.label,
          mint: t.mint,
          name: t.name,
          priceUsd: t.priceUsd,
          smartHolders: holders.get(t.mint) ?? 0,
          symbol: t.symbol,
        }
      }),
  )
  heldTokens.sort((a, b) => b.smartHolders - a.smartHolders)

  return { heldTokens, tokensChecked: checked.length, updatedAt: new Date().toISOString(), wallets }
}

type Ranking = Omit<SmartMoneyResponse, 'recentBuys'>

/** Smallest buy that counts as a "smart trade" (the N3 alert bar is $500; the card shows smaller ones too). */
const MIN_BUY_USD = 100
const TRADE_TOKENS = 6

/** Recent buys by ranked wallets on the tokens they still hold, newest first, with the late meter. */
async function recentBuys(ranking: Ranking): Promise<SmartBuy[]> {
  const smart = new Map(ranking.wallets.map((w) => [w.address, w]))
  const out: SmartBuy[] = []

  await Promise.all(
    ranking.heldTokens.slice(0, TRADE_TOKENS).map(async (token) => {
      try {
        const now = num(token.priceUsd)
        if (now === null || now <= 0) return
        const raw = (await tokenTrades(token.mint)).value.data
        const trades: Trade[] = raw.flatMap(({ attributes: a }) => {
          const wallet = smart.get(a.tx_from_address)
          const volumeUsd = num(a.volume_in_usd)
          if (!wallet || volumeUsd === null) return []
          // For a buy the token is what the wallet received; for a sell it is what it gave.
          const priceUsd = num(a.kind === 'buy' ? a.price_to_in_usd : a.price_from_in_usd)
          const tokenSide = a.kind === 'buy' ? a.to_token_address : a.from_token_address
          if (priceUsd === null || tokenSide !== token.mint) return []
          return [{ at: Date.parse(a.block_timestamp), kind: a.kind, priceUsd, volumeUsd, wallet: a.tx_from_address }]
        })

        const newestPerWallet = new Map<string, Trade>()
        for (const t of trades) {
          if (t.kind !== 'buy' || t.volumeUsd < MIN_BUY_USD) continue
          const seen = newestPerWallet.get(t.wallet)
          if (!seen || t.at > seen.at) newestPerWallet.set(t.wallet, t)
        }
        for (const buy of newestPerWallet.values()) {
          const entry = averageBuyPrice(trades, buy.wallet)
          if (entry === null) continue
          out.push({
            amountUsd: buy.volumeUsd,
            at: new Date(buy.at).toISOString(),
            entryPriceUsd: entry,
            imageUrl: token.imageUrl,
            label: token.label,
            latePct: latePct(now, entry),
            mint: token.mint,
            nowPriceUsd: now,
            symbol: token.symbol,
            wallet: buy.wallet,
            walletLabel: smart.get(buy.wallet)?.label ?? null,
          })
        }
      } catch {
        // No trade data for this token (plan or token age); it just contributes no buys.
      }
    }),
  )

  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10)
}

async function ranking(): Promise<Ranking> {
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

/** The ranking is rebuilt every 15 min; the recent buys are recomputed from 60 s cached trades on each call. */
export async function getSmartMoney(): Promise<SmartMoneyResponse> {
  const base = await ranking()
  return { ...base, recentBuys: await recentBuys(base) }
}
