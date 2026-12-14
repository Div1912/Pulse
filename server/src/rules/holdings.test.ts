import { describe, expect, it } from 'vitest'

import type { Holding } from '../api-types'
import {
  mergeHoldings,
  reconcileChainHoldings,
  solHolding,
  tokenPnlByMint,
  USDC_MINT,
  walletPnlTotals,
  WRAPPED_SOL,
} from './holdings'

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
  it('drops stale CoinGecko SOL when RPC confirms 0 lamports', () => {
    expect(mergeHoldings([h(WRAPPED_SOL, 'SOL', 5)], null, true)).toHaveLength(0)
  })
})

describe('reconcileChainHoldings', () => {
  it('shows newly swapped on-chain tokens immediately even before CoinGecko wallet indexer catches up', () => {
    const freshMint = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
    const out = reconcileChainHoldings({
      chainTokens: [
        { balance: '1000000', decimals: 5, mint: freshMint, uiAmount: 1_000_000 },
        { balance: '25', decimals: 6, mint: USDC_MINT, uiAmount: 25 },
      ],
      fromCoinGecko: [],
      metaByMint: new Map([
        [USDC_MINT, { name: 'USD Coin', priceUsd: 1, symbol: 'USDC' }],
        [freshMint, { name: 'Bonk', priceUsd: 0.00002, symbol: 'BONK' }],
      ]),
      recentBoughtMints: new Set([freshMint]),
      tokenPnl: new Map([[freshMint, 1.5]]),
    })
    expect(out).toHaveLength(2)
    expect(out.find((x) => x.mint === freshMint)).toMatchObject({
      balance: '1000000',
      pnlUsd: 1.5,
      priceUsd: 0.00002,
      symbol: 'BONK',
      valueUsd: 20,
    })
    expect(out.find((x) => x.mint === USDC_MINT)).toMatchObject({ balance: '25', symbol: 'USDC', valueUsd: 25 })
  })

  it('overrides stale CoinGecko balances and drops tokens sold to 0 on-chain', () => {
    const keptMint = 'MintKept11111111111111111111111111111111111'
    const soldMint = 'MintSold11111111111111111111111111111111111'
    const out = reconcileChainHoldings({
      chainTokens: [{ balance: '4', decimals: 6, mint: keptMint, uiAmount: 4 }],
      fromCoinGecko: [
        { ...h(keptMint, 'KEPT', 20), balance: '2', priceUsd: 10 },
        { ...h(soldMint, 'SOLD', 50), balance: '5', priceUsd: 10 },
      ],
      metaByMint: new Map(),
      recentBoughtMints: new Set(),
      tokenPnl: new Map(),
    })
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ balance: '4', mint: keptMint, valueUsd: 40 })
  })

  it('falls back to CoinGecko list when RPC chainTokens is null', () => {
    const cg = [h('usdc', 'USDC', 10)]
    const out = reconcileChainHoldings({
      chainTokens: null,
      fromCoinGecko: cg,
      metaByMint: new Map(),
      recentBoughtMints: new Set(),
      tokenPnl: new Map(),
    })
    expect(out).toEqual(cg)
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
