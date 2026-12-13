import type { Holding } from '../api-types'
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
