import type { LoggedTrade } from './positions'

export interface TimedTrade extends LoggedTrade {
  at: number
}

const IST_OFFSET_MS = 5.5 * 60 * 60_000
const DAY_MS = 24 * 60 * 60_000

/** Start of the current day in IST, as a UTC timestamp. */
export function istDayStart(now: number): number {
  return Math.floor((now + IST_OFFSET_MS) / DAY_MS) * DAY_MS - IST_OFFSET_MS
}

/**
 * Net realised result of sells made today (IST), using each token's average cost at the time of the sale.
 * Only trades made through Pulse are in the log (PRODUCT §7.6). Negative = loss.
 */
export function realizedToday(trades: TimedTrade[], now: number): number {
  const start = istDayStart(now)
  const book = new Map<string, { cost: number; tokens: number }>()
  let result = 0

  for (const t of [...trades].sort((a, b) => a.at - b.at)) {
    const pos = book.get(t.mint) ?? { cost: 0, tokens: 0 }
    if (t.side === 'buy') {
      pos.cost += t.usd
      pos.tokens += t.tokens
    } else if (pos.tokens > 0) {
      const sold = Math.min(t.tokens, pos.tokens)
      const costOfSold = (pos.cost / pos.tokens) * sold
      if (t.at >= start) result += t.usd - costOfSold
      pos.cost -= costOfSold
      pos.tokens -= sold
    }
    book.set(t.mint, pos)
  }
  return result
}

/** True when today's realised loss has reached the user's limit. A null or zero limit means off. */
export function lossLimitReached(trades: TimedTrade[], limitUsd: number | null, now: number): boolean {
  if (limitUsd === null || limitUsd <= 0) return false
  return -realizedToday(trades, now) >= limitUsd
}
