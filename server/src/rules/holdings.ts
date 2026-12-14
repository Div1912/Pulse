import type { Holding, WalletPnl } from '../api-types'
import { LAMPORTS_PER_SOL, rawToDecimal } from './amount'

export const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'

export interface ChainTokenBalance {
  balance: string
  decimals: number
  mint: string
  uiAmount: number
}

export interface TokenDisplayMeta {
  name: string
  priceUsd: number | null
  symbol: string
}

/**
 * Reconciles CoinGecko's indexed token list with live SPL + Token-2022 balances read from Solana RPC.
 * - Live on-chain balances override stale CoinGecko amounts (and drop tokens sold down to 0).
 * - Newly swapped tokens not yet indexed by CoinGecko appear immediately using `metaByMint` or fallback symbols.
 * - When `chainTokens` is null (RPC unavailable), falls back to CoinGecko's list unchanged.
 */
export function reconcileChainHoldings(options: {
  chainTokens: ChainTokenBalance[] | null
  fromCoinGecko: Holding[]
  metaByMint: Map<string, TokenDisplayMeta>
  recentBoughtMints: Set<string>
  tokenPnl: Map<string, number>
}): Holding[] {
  const { chainTokens, fromCoinGecko, metaByMint, recentBoughtMints, tokenPnl } = options
  if (chainTokens === null) return fromCoinGecko

  const cgByMint = new Map<string, Holding>()
  for (const h of fromCoinGecko) {
    if (h.mint !== WRAPPED_SOL) cgByMint.set(h.mint, h)
  }

  const out: Holding[] = []
  for (const entry of chainTokens) {
    if (entry.uiAmount <= 0 || entry.mint === WRAPPED_SOL) continue
    const cg = cgByMint.get(entry.mint)
    const meta = metaByMint.get(entry.mint)
    const priceUsd = cg?.priceUsd ?? meta?.priceUsd ?? null
    const valueUsd = priceUsd !== null ? entry.uiAmount * priceUsd : 0
    const isFresh = recentBoughtMints.has(entry.mint) || entry.mint === USDC_MINT
    // Hide unpriced dust unless it was just bought in Pulse; hide priced dust under $0.01 unless just bought.
    if (priceUsd !== null && valueUsd < 0.01 && !isFresh) continue
    if (priceUsd === null && !isFresh) continue

    const fallbackSymbol = `${entry.mint.slice(0, 4)}…${entry.mint.slice(-4)}`
    out.push({
      balance: entry.balance,
      change24hPct: cg?.change24hPct ?? null,
      mint: entry.mint,
      name: cg?.name ?? meta?.name ?? meta?.symbol ?? fallbackSymbol,
      pnlUsd: cg?.pnlUsd ?? tokenPnl.get(entry.mint) ?? null,
      priceUsd,
      symbol: cg?.symbol ?? meta?.symbol ?? fallbackSymbol,
      valueUsd,
    })
  }
  return out
}

/** The wallet's SOL as a holding, read from the chain and priced by CoinGecko. Null when the wallet has none. */
export function solHolding(lamports: bigint, priceUsd: number, change24hPct: number | null): Holding | null {
  if (lamports <= 0n) return null
  return {
    balance: rawToDecimal(lamports.toString(), 9),
    change24hPct,
    mint: WRAPPED_SOL,
    name: 'Solana',
    priceUsd,
    pnlUsd: null,
    symbol: 'SOL',
    valueUsd: (Number(lamports) / LAMPORTS_PER_SOL) * priceUsd,
  }
}

/**
 * CoinGecko's list plus the SOL read from the chain, biggest first. When the chain gave SOL it replaces CoinGecko's own
 * native entry, so SOL is never counted twice; when it did not, CoinGecko's entry stays unless `replaceSol` is true.
 */
export function mergeHoldings(fromCoinGecko: Holding[], sol: Holding | null, replaceSol = false): Holding[] {
  const rest = sol || replaceSol ? fromCoinGecko.filter((h) => h.mint !== WRAPPED_SOL) : fromCoinGecko
  return [...rest, ...(sol ? [sol] : [])].sort((a, b) => b.valueUsd - a.valueUsd)
}

const n = (v: string | number | null | undefined) => {
  if (v === null || v === undefined || v === '') return null
  const x = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(x) ? x : null
}

/** Wallet totals from CoinGecko PnL; null when CoinGecko gave neither figure. Total = realized + unrealized. */
export function walletPnlTotals(attrs: {
  total_realized_pnl_usd: string | number | null
  total_unrealized_pnl_usd: string | number | null
}): WalletPnl | null {
  const realized = n(attrs.total_realized_pnl_usd)
  const unrealized = n(attrs.total_unrealized_pnl_usd)
  if (realized === null && unrealized === null) return null
  return { realizedUsd: realized ?? 0, totalUsd: (realized ?? 0) + (unrealized ?? 0), unrealizedUsd: unrealized ?? 0 }
}

/** Per-token all-time profit (realized + unrealized) by mint; tokens CoinGecko has no figures for are left out. */
export function tokenPnlByMint(
  stats: {
    network: string
    address: string
    realized_pnl_usd: string | number | null
    unrealized_pnl_usd: string | number | null
  }[],
): Map<string, number> {
  const out = new Map<string, number>()
  for (const t of stats) {
    if (t.network !== 'solana') continue
    const r = n(t.realized_pnl_usd)
    const u = n(t.unrealized_pnl_usd)
    if (r === null && u === null) continue
    out.set(t.address, (r ?? 0) + (u ?? 0))
  }
  return out
}
