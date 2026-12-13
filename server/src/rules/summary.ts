import { MIN_HELD_USD } from './alerts'

/** N6 morning summary (PRODUCT §7.4): 9:00 in India, only for people who held tokens overnight. */
const IST_MS = 5.5 * 3_600_000
export const SUMMARY_HOUR = 9
/** The summary is sent in the first minute the engine runs from 9:00, up to this many hours late (server restarts). */
const LATE_HOURS = 3

/** Calendar day in IST, `YYYY-MM-DD`. */
export const istDay = (now: number) => new Date(now + IST_MS).toISOString().slice(0, 10)

const istHour = (now: number) => new Date(now + IST_MS).getUTCHours()

export const isSummaryTime = (now: number) => {
  const h = istHour(now)
  return h >= SUMMARY_HOUR && h < SUMMARY_HOUR + LATE_HOURS
}

export interface SummaryHolding {
  symbol: string
  valueUsd: number
  change24hPct: number | null
}

const usd = (n: number) => `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n.toFixed(2)}`
const signed = (pct: number) => `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(1)}%`

/** Title and caption for the morning card, or null when there is nothing worth ≥ $1 held. */
export function buildSummary(holdings: SummaryHolding[]): { caption: string; title: string } | null {
  const held = holdings.filter((h) => h.valueUsd >= MIN_HELD_USD)
  if (held.length === 0) return null
  const total = held.reduce((sum, h) => sum + h.valueUsd, 0)

  // Value a day ago = value / (1 + change); holdings without a 24 h figure are left out of the move.
  let now = 0
  let before = 0
  for (const h of held) {
    if (h.change24hPct === null || h.change24hPct <= -100) continue
    now += h.valueUsd
    before += h.valueUsd / (1 + h.change24hPct / 100)
  }
  const move = before > 0 ? ((now - before) / before) * 100 : null

  const ranked = held
    .filter((h) => h.change24hPct !== null)
    .sort((a, b) => (b.change24hPct ?? 0) - (a.change24hPct ?? 0))
  const best = ranked[0]
  const worst = ranked[ranked.length - 1]
  const parts = [
    move === null ? null : `${signed(move)} in 24 h`,
    best && best.change24hPct !== null ? `best ${best.symbol} ${signed(best.change24hPct)}` : null,
    worst && worst !== best && worst.change24hPct !== null
      ? `weakest ${worst.symbol} ${signed(worst.change24hPct)}`
      : null,
  ].filter((p): p is string => p !== null)

  return {
    caption: parts.length > 0 ? parts.join(' · ') : 'Open Pulse to see how your tokens are doing.',
    title: `Good morning · you hold ${usd(total)}`,
  }
}
