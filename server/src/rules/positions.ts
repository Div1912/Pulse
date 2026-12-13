import type { Position } from '../api-types'

export interface LoggedTrade {
  mint: string
  symbol: string
  side: 'buy' | 'sell'
  usd: number
  tokens: number
}

/** Profit per token from the Pulse trade log. `valueByMint` is what the wallet holds now (USD). */
export function buildPositions(trades: LoggedTrade[], valueByMint: Map<string, number>): Position[] {
  const byMint = new Map<string, { symbol: string; spent: number; got: number; bought: number }>()
  for (const t of trades) {
    const p = byMint.get(t.mint) ?? { bought: 0, got: 0, spent: 0, symbol: t.symbol }
    if (t.side === 'buy') {
      p.spent += t.usd
      p.bought += t.tokens
    } else {
      p.got += t.usd
    }
    byMint.set(t.mint, p)
  }

  return [...byMint.entries()]
    .map(([mint, p]): Position => {
      const valueUsd = valueByMint.get(mint) ?? 0
      const pnlUsd = valueUsd + p.got - p.spent
      return {
        avgEntryUsd: p.bought > 0 ? p.spent / p.bought : null,
        investedUsd: p.spent,
        mint,
        open: valueUsd > 0.01,
        pnlPct: p.spent > 0 ? (pnlUsd / p.spent) * 100 : null,
        pnlUsd,
        soldUsd: p.got,
        symbol: p.symbol,
        valueUsd,
      }
    })
    .sort((a, b) => b.valueUsd - a.valueUsd || Math.abs(b.pnlUsd) - Math.abs(a.pnlUsd))
}
