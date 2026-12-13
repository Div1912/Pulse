import { describe, expect, it } from 'vitest'

import type { Holding } from '../api-types'
import { mergeHoldings, solHolding, WRAPPED_SOL } from './holdings'

const h = (mint: string, symbol: string, valueUsd: number): Holding => ({
  balance: '1',
  change24hPct: null,
  mint,
  name: symbol,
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
