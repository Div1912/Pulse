export interface Trade {
  wallet: string
  kind: 'buy' | 'sell'
  /** USD price of the token at the time of the trade. */
  priceUsd: number
  volumeUsd: number
  at: number
}

/** Volume-weighted average buy price of a wallet over the given trades, or null if it made no buy. */
export function averageBuyPrice(trades: Trade[], wallet: string): number | null {
  let usd = 0
  let tokens = 0
  for (const t of trades) {
    if (t.wallet !== wallet || t.kind !== 'buy' || t.priceUsd <= 0 || t.volumeUsd <= 0) continue
    usd += t.volumeUsd
    tokens += t.volumeUsd / t.priceUsd
  }
  return tokens > 0 ? usd / tokens : null
}

/** (now − entry) ÷ entry in percent. */
export const latePct = (nowPrice: number, entryPrice: number) => ((nowPrice - entryPrice) / entryPrice) * 100

export type LateTone = 'green' | 'amber' | 'red'

/** < 5 % green · 5–20 % amber · > 20 % red. Below entry is green. */
export const lateTone = (pct: number): LateTone => (pct < 5 ? 'green' : pct <= 20 ? 'amber' : 'red')

/** Share of a wallet's bought tokens that it has since sold (0–1), over the given trades. */
export function soldShare(trades: Trade[], wallet: string): number {
  let bought = 0
  let sold = 0
  for (const t of trades) {
    if (t.wallet !== wallet || t.priceUsd <= 0) continue
    const tokens = t.volumeUsd / t.priceUsd
    if (t.kind === 'buy') bought += tokens
    else sold += tokens
  }
  return bought > 0 ? Math.min(1, sold / bought) : 0
}
