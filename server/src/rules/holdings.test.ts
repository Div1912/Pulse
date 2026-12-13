import { describe, expect, it } from 'vitest'

import type { Holding } from '../api-types'
import { mergeHoldings, solHolding, tokenPnlByMint, walletPnlTotals, WRAPPED_SOL } from './holdings'

const h = (mint: string, symbol: string, valueUsd: number): Holding => ({
  balance: '1',
  change24hPct: null,
  mint,
  name: symbol,
  pnlUsd: null,
  priceUsd: null,
  symbol,
  valueUsd,
})

describe('solHolding', () => {
  it('values lamports at the SOL price with an exact balance', () => {
    const sol = solHolding(1_500_000_000n, 100, 2.5)
    expect(sol).toMatchObject({ balance: '1.5', change24hPct: 2.5, mint: WRAPPED_SOL, symbol: 'SOL' })
    expect(sol?.valueUsd).toBeCloseTo(150, 9)
  })
  it('is null for an empty wallet', () => {
    expect(solHolding(0n, 100, null)).toBeNull()
  })
})

describe('mergeHoldings', () => {
  it('adds SOL, replaces the native entry from CoinGecko and sorts by value', () => {
    const sol = solHolding(2_000_000_000n, 100, null)
    const out = mergeHoldings([h('usdc', 'USDC', 50), h(WRAPPED_SOL, 'SOL', 1)], sol)
    expect(out.map((x) => [x.symbol, Math.round(x.valueUsd)])).toEqual([
      ['SOL', 200],
      ['USDC', 50],
    ])
  })
  it('keeps CoinGecko’s SOL when the chain gave none', () => {
    expect(mergeHoldings([h(WRAPPED_SOL, 'SOL', 5)], null)).toHaveLength(1)
  })
})

describe('wallet pnl', () => {
  it('adds realized and unrealized, and is null when CoinGecko has neither', () => {
    expect(walletPnlTotals({ total_realized_pnl_usd: '120.5', total_unrealized_pnl_usd: -20 })).toEqual({
      realizedUsd: 120.5,
      totalUsd: 100.5,
      unrealizedUsd: -20,
    })
    expect(walletPnlTotals({ total_realized_pnl_usd: null, total_unrealized_pnl_usd: null })).toBeNull()
  })
  it('maps per-token profit by mint, Solana only', () => {
    const m = tokenPnlByMint([
      { address: 'A', network: 'solana', realized_pnl_usd: '10', unrealized_pnl_usd: '4.2' },
      { address: 'B', network: 'solana', realized_pnl_usd: null, unrealized_pnl_usd: null },
      { address: 'C', network: 'eth', realized_pnl_usd: '1', unrealized_pnl_usd: '1' },
    ])
    expect([...m]).toEqual([['A', 14.2]])
  })
})
