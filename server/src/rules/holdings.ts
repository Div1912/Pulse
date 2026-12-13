import type { Holding, WalletPnl } from '../api-types'
import { LAMPORTS_PER_SOL, rawToDecimal } from './amount'

export const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'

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
 * native entry, so SOL is never counted twice; when it did not, CoinGecko's entry stays.
 */
export function mergeHoldings(fromCoinGecko: Holding[], sol: Holding | null): Holding[] {
  const rest = sol ? fromCoinGecko.filter((h) => h.mint !== WRAPPED_SOL) : fromCoinGecko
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
