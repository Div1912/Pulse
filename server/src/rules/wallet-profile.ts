import { averageBuyPrice, latePct, soldShare, type Trade } from './late'

export interface ProfileTrade {
  kind: 'buy' | 'sell'
  volumeUsd: number
  priceUsd: number
  at: number
  /** Buys only: the price now against the wallet's average buy in these trades. Null when it cannot be worked out. */
  latePct: number | null
  /** Buys only: how much of what the wallet bought in these trades it has since sold (0–100). */
  soldPct: number | null
}

/**
 * One wallet's trades in one token, newest first. `all` is every trade on the token (not only this wallet's), so the
 * entry price and the sold share are worked out the same way as for the Smart Money card.
 */
export function profileTrades(all: Trade[], wallet: string, nowPrice: number | null): ProfileTrade[] {
  const entry = averageBuyPrice(all, wallet)
  const sold = Math.round(soldShare(all, wallet) * 100)
  return all
    .filter((t) => t.wallet === wallet)
    .sort((a, b) => b.at - a.at)
    .map((t) => ({
      at: t.at,
      kind: t.kind,
      latePct:
        t.kind === 'buy' && entry !== null && nowPrice !== null && nowPrice > 0 ? latePct(nowPrice, entry) : null,
      priceUsd: t.priceUsd,
      soldPct: t.kind === 'buy' ? sold : null,
      volumeUsd: t.volumeUsd,
    }))
}
