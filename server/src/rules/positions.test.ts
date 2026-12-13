import { describe, expect, it } from 'vitest'

import { buildPositions, type LoggedTrade } from './positions'

const trade = (side: 'buy' | 'sell', usd: number, tokens: number, mint = 'A'): LoggedTrade => ({
  mint,
  side,
  symbol: mint,
  tokens,
  usd,
})

describe('buildPositions', () => {
  it('open position: profit = value now − money in', () => {
    const [p] = buildPositions([trade('buy', 20, 1000)], new Map([['A', 30]]))
    expect(p).toMatchObject({ avgEntryUsd: 0.02, investedUsd: 20, open: true, pnlUsd: 10, pnlPct: 50 })
  })
  it('counts money already taken out by sells', () => {
    const [p] = buildPositions([trade('buy', 20, 1000), trade('sell', 15, 500)], new Map([['A', 12]]))
    expect(p?.pnlUsd).toBeCloseTo(7, 9)
    expect(p?.soldUsd).toBe(15)
  })
  it('closed position keeps its realised result and is not open', () => {
    const [p] = buildPositions([trade('buy', 20, 1000), trade('sell', 12, 1000)], new Map())
    expect(p).toMatchObject({ open: false, pnlUsd: -8, valueUsd: 0 })
  })
  it('averages the entry over several buys and keeps tokens apart', () => {
    const list = buildPositions(
      [trade('buy', 10, 100), trade('buy', 10, 50), trade('buy', 5, 5, 'B')],
      new Map([
        ['A', 0],
        ['B', 5],
      ]),
    )
    expect(list.find((p) => p.mint === 'A')?.avgEntryUsd).toBeCloseTo(20 / 150, 9)
    expect(list.find((p) => p.mint === 'B')?.pnlUsd).toBe(0)
  })
})
