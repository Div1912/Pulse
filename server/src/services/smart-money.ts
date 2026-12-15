import type { HeldToken, Holding, SmartBuy, SmartMoneyResponse, WalletProfile, WalletTrade } from '../api-types'
import { averageBuyPrice, latePct, soldShare, type Trade } from '../rules/late'
import { countHolders, rankBy30d, rankWallets, type TokenTraders } from '../rules/smart-wallets'
import { wallet30d } from '../rules/wallet-30d'
import { FOLLOWED_BUY_WINDOW_MS, MIN_FOLLOWED_BUY_USD } from '../rules/alerts'
import { profileTrades } from '../rules/wallet-profile'
import { walletPnlTotals } from '../rules/holdings'
import {
  tokenInfo,
  tokenTrades,
  topTraders,
  trendingPools,
  walletBalances,
  walletPnl,
  walletTrades30d,
  type PoolAttributes,
} from './coingecko/rest'
import { assess, num } from './token-safety'
import { resolveSkrNames, skrNameOf } from './seeker-identity'

/** Eligibility (D-09): liquidity ≥ $100k and 24 h volume ≥ $50k. */
const MIN_LIQUIDITY = 100_000
const MIN_VOLUME_24H = 50_000
const MAX_TOKENS = 10
const CACHE_MS = 15 * 60_000
/** Wallets checked for 30-day profit before the top 10 are kept. */
const CANDIDATES = 25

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

  // Candidates from top traders, then ranked by their real 30-day profit from their own trades.
  const candidates = rankWallets(checked, CANDIDATES)
  const now = Date.now()
  for (let i = 0; i < candidates.length; i += 5) {
    await Promise.all(
      candidates.slice(i, i + 5).map(async (w) => {
        try {
          const stats = await stats30d(w.address, now)
          w.pnl30dUsd = stats.pnlUsd
          w.winPct = stats.winPct
          w.trades30d = stats.trades
        } catch {
          // No 30-day data for this wallet (plan or endpoint); it can still rank on top-trader profit.
        }
      }),
    )
  }
  const ranked = rankBy30d(candidates)
  // .skr name first (plan §07 Seeker bonus), then CoinGecko's label.
  await resolveSkrNames(ranked.map((w) => w.address))
  const wallets = ranked.map((w) => ({ ...w, label: skrNameOf(w.address) ?? w.label }))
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

/** A wallet's last 30 days (profit, win rate, trades) from its CoinGecko trades. Throws when unavailable. */
async function stats30d(address: string, now: number) {
  const rows = (await walletTrades30d(address)).value.flatMap(({ attributes: a }) => {
    if (a.is_anomalous) return []
    const volumeUsd = num(a.volume_in_usd)
    const fromAmount = num(a.from_token_amount)
    const toAmount = num(a.to_token_amount)
    if (volumeUsd === null || fromAmount === null || toAmount === null) return []
    const at = Date.parse(a.block_timestamp)
    return [{ at, fromAmount, fromToken: a.from_token_address, toAmount, toToken: a.to_token_address, volumeUsd }]
  })
  return wallet30d(rows, now)
}

type Ranking = Omit<SmartMoneyResponse, 'recentBuys' | 'topPredictors'>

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
            soldPct: Math.round(soldShare(trades, buy.wallet) * 100),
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

/**
 * Smart holders per token from the last ranking, without waiting: a cold server starts the ranking in the background and
 * returns an empty map, so the feed never waits on it.
 */
export function smartHoldersNow(): Map<string, number> {
  return new Map(smartTokensNow().map((t) => [t.mint, t.smartHolders]))
}

/** The tokens smart wallets hold, from the last ranking (empty on a cold server, which starts the ranking). */
export function smartTokensNow(): HeldToken[] {
  if (!cache) void ranking().catch(() => undefined)
  return cache?.value.heldTokens ?? []
}

/** The ranking is rebuilt every 15 min; the recent buys are recomputed from 60 s cached trades on each call. */
export async function getSmartMoney(): Promise<Omit<SmartMoneyResponse, 'topPredictors'>> {
  const base = await ranking()
  return { ...base, recentBuys: await recentBuys(base) }
}

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
const PROFILE_HOLDINGS = 5
const PROFILE_TRADES = 15

/** S12: one wallet's place in the ranking, its trades in the tracked tokens (24 h) and its biggest holdings. */
export async function getWalletProfile(address: string): Promise<WalletProfile> {
  const [base, , pnlRes, last30] = await Promise.all([
    ranking(),
    resolveSkrNames([address]),
    walletPnl(address).catch(() => null),
    stats30d(address, Date.now()).catch(() => null),
  ])
  const index = base.wallets.findIndex((w) => w.address === address)
  const ranked = index >= 0 ? base.wallets[index] : null

  const trades: WalletTrade[] = []
  await Promise.all(
    base.heldTokens.map(async (token) => {
      try {
        const now = num(token.priceUsd)
        const all: Trade[] = (await tokenTrades(token.mint)).value.data.flatMap(({ attributes: a }) => {
          const volumeUsd = num(a.volume_in_usd)
          const priceUsd = num(a.kind === 'buy' ? a.price_to_in_usd : a.price_from_in_usd)
          const tokenSide = a.kind === 'buy' ? a.to_token_address : a.from_token_address
          if (volumeUsd === null || priceUsd === null || tokenSide !== token.mint) return []
          return [{ at: Date.parse(a.block_timestamp), kind: a.kind, priceUsd, volumeUsd, wallet: a.tx_from_address }]
        })
        for (const t of profileTrades(all, address, now)) {
          trades.push({
            amountUsd: t.volumeUsd,
            at: new Date(t.at).toISOString(),
            imageUrl: token.imageUrl,
            kind: t.kind,
            label: token.label,
            latePct: t.latePct,
            mint: token.mint,
            soldPct: t.soldPct,
            symbol: token.symbol,
          })
        }
      } catch {
        // No trade data for this token; it just adds no rows.
      }
    }),
  )
  trades.sort((a, b) => b.at.localeCompare(a.at))

  const holdings: Holding[] | null = await walletBalances(address)
    .then((res) =>
      res.value.data.attributes.balances
        .flatMap((b): Holding[] => {
          const valueUsd = num(b.value_usd)
          if (valueUsd === null || b.balance === null) return []
          return [
            {
              balance: b.balance,
              change24hPct: num(b.h24_price_change_percentage),
              mint: b.token_type === 'native' ? WRAPPED_SOL : b.address,
              name: b.name,
              pnlUsd: null,
              priceUsd: num(b.price_usd),
              symbol: b.symbol,
              valueUsd,
            },
          ]
        })
        .slice(0, PROFILE_HOLDINGS),
    )
    .catch(() => null)

  return {
    address,
    holdings,
    label: skrNameOf(address) ?? ranked?.label ?? null,
    pnl: pnlRes ? walletPnlTotals(pnlRes.value.data.attributes) : null,
    rank: ranked ? index + 1 : null,
    pnl30dUsd: last30?.pnlUsd ?? null,
    realizedPnlUsd: ranked?.realizedPnlUsd ?? null,
    trades30d: last30?.trades ?? null,
    winPct: last30?.winPct ?? null,
    tokensInProfit: ranked?.tokensInProfit ?? null,
    tokensTraded: ranked?.tokensTraded ?? null,
    trades: trades.slice(0, PROFILE_TRADES),
    updatedAt: new Date().toISOString(),
  }
}

/** Cached set of ranked smart wallet addresses for O(1) trade-feed badges (zero extra API calls). */
export function smartWalletAddressesNow(): Set<string> {
  return new Set((cache?.value.wallets ?? []).map((w) => w.address))
}

export interface FollowedBuy {
  wallet: string
  walletLabel: string | null
  mint: string
  symbol: string
  label: HeldToken['label']
  amountUsd: number
  /** Block time, ms epoch. */
  at: number
  /** Price now against the wallet's average buy in the last 24 h; null when it cannot be worked out. */
  latePct: number | null
  /** Share of its last-24 h buys this wallet has already sold (0–100). */
  soldPct: number
}

/**
 * Buys of at least $500 in the last 10 minutes by any of `wallets`, in the tokens the smart-money ranking tracks
 * (CoinGecko only lists trades per token, so a followed wallet's buy elsewhere is not seen).
 */
export async function followedBuys(wallets: Set<string>, now = Date.now()): Promise<FollowedBuy[]> {
  const base = await ranking()
  const labels = new Map(base.wallets.map((w) => [w.address, w.label]))
  await resolveSkrNames([...wallets])
  for (const w of wallets) {
    const skr = skrNameOf(w)
    if (skr) labels.set(w, skr)
  }
  const out: FollowedBuy[] = []

  await Promise.all(
    base.heldTokens.map(async (token) => {
      try {
        const price = num(token.priceUsd)
        const all: Trade[] = (await tokenTrades(token.mint)).value.data.flatMap(({ attributes: a }) => {
          const volumeUsd = num(a.volume_in_usd)
          const priceUsd = num(a.kind === 'buy' ? a.price_to_in_usd : a.price_from_in_usd)
          const tokenSide = a.kind === 'buy' ? a.to_token_address : a.from_token_address
          if (volumeUsd === null || priceUsd === null || tokenSide !== token.mint) return []
          return [{ at: Date.parse(a.block_timestamp), kind: a.kind, priceUsd, volumeUsd, wallet: a.tx_from_address }]
        })
        for (const t of all) {
          if (t.kind !== 'buy' || !wallets.has(t.wallet) || t.volumeUsd < MIN_FOLLOWED_BUY_USD) continue
          if (now - t.at > FOLLOWED_BUY_WINDOW_MS) continue
          const entry = averageBuyPrice(all, t.wallet)
          out.push({
            amountUsd: t.volumeUsd,
            at: t.at,
            label: token.label,
            latePct: entry !== null && price !== null && price > 0 ? latePct(price, entry) : null,
            mint: token.mint,
            soldPct: Math.round(soldShare(all, t.wallet) * 100),
            symbol: token.symbol,
            wallet: t.wallet,
            walletLabel: labels.get(t.wallet) ?? null,
          })
        }
      } catch {
        // No trade data for this token; it adds no alerts.
      }
    }),
  )
  return out.sort((a, b) => a.at - b.at)
}
