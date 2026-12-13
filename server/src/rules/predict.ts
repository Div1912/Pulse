import type { PredictAccuracy, PredictDirection, PredictOutcome, PredictTf } from '../api-types'

/** PRODUCT §7.5. Candles align to UTC clock boundaries of their length. */
export const TIMEFRAMES: PredictTf[] = [1, 5, 10]
export const LOCK_BEFORE_MS = 10_000
export const SETTLE_AFTER_MS = 60_000
/** After this long past the candle close with no data, the call is voided as "data unavailable". */
export const GIVE_UP_AFTER_MS = 10 * 60_000
export const POINTS_PER_WIN = 10

const tfMs = (tf: PredictTf) => tf * 60_000

/** Start of the next candle that has not opened yet. */
export function nextCandleOpen(now: number, tf: PredictTf): number {
  return (Math.floor(now / tfMs(tf)) + 1) * tfMs(tf)
}

export const lockAt = (candleOpen: number) => candleOpen - LOCK_BEFORE_MS

/** A call is accepted only up to 10 s before the candle opens. Server time only. */
export const canCall = (now: number, candleOpen: number) => now <= lockAt(candleOpen)

export const isDue = (now: number, candleOpen: number, tf: PredictTf) => now >= candleOpen + tfMs(tf) + SETTLE_AFTER_MS

export const shouldGiveUp = (now: number, candleOpen: number, tf: PredictTf) =>
  now >= candleOpen + tfMs(tf) + GIVE_UP_AFTER_MS

/** close > open → up wins, close < open → down wins, equal → void (refund). */
export function decide(open: number, close: number): PredictDirection | 'void' {
  if (close > open) return 'up'
  if (close < open) return 'down'
  return 'void'
}

export function outcomeOf(called: PredictDirection, open: number, close: number): Exclude<PredictOutcome, 'pending'> {
  const result = decide(open, close)
  return result === 'void' ? 'void' : result === called ? 'won' : 'lost'
}

/** 10 points for a correct call, doubled for Seeker Genesis holders. Wrong or void earns nothing. */
export const pointsFor = (outcome: PredictOutcome, isGenesis: boolean) =>
  outcome === 'won' ? POINTS_PER_WIN * (isGenesis ? 2 : 1) : 0

export interface SettledCall {
  tf: PredictTf
  outcome: PredictOutcome
  points: number
  candleOpen: number
}

/** Streak = consecutive wins, newest last. A loss resets it; a void leaves it unchanged. */
export function streakOf(calls: SettledCall[]): number {
  let streak = 0
  for (const call of [...calls].sort((a, b) => a.candleOpen - b.candleOpen)) {
    if (call.outcome === 'won') streak += 1
    else if (call.outcome === 'lost') streak = 0
  }
  return streak
}

/** Accuracy per timeframe: correct ÷ (correct + wrong), shown only after 10 settled calls. */
export function accuracyOf(calls: SettledCall[]): PredictAccuracy[] {
  return TIMEFRAMES.map((tf) => {
    const mine = calls.filter((c) => c.tf === tf)
    const correct = mine.filter((c) => c.outcome === 'won').length
    const wrong = mine.filter((c) => c.outcome === 'lost').length
    const total = correct + wrong
    return { correct, pct: total >= 10 ? Math.round((correct / total) * 100) : null, tf, wrong }
  })
}

export type Candle = [number, number, number, number, number, number]

/**
 * Oldest-first candles of `tf` minutes. CoinGecko has no 10-minute candle, so 5-minute candles are merged into
 * clock-aligned pairs. A bucket with only one of its two candles is kept as is (no trades in the other half).
 */
export function toTimeframe(fiveOrOneMinute: Candle[], tf: PredictTf): Candle[] {
  const ordered = [...fiveOrOneMinute].sort((a, b) => a[0] - b[0])
  if (tf !== 10) return ordered
  const buckets = new Map<number, Candle>()
  for (const c of ordered) {
    const key = Math.floor(c[0] / 600) * 600
    const b = buckets.get(key)
    buckets.set(
      key,
      b
        ? [key, b[1], Math.max(b[2], c[2]), Math.min(b[3], c[3]), c[4], b[5] + c[5]]
        : [key, c[1], c[2], c[3], c[4], c[5]],
    )
  }
  return [...buckets.values()]
}

const IST_MS = 5.5 * 3_600_000
const WEEK_MS = 7 * 86_400_000

/** Monday 00:00 IST of the week that contains `now`, as ms epoch (PRODUCT §7.5, D-11). */
export function istWeekStart(now: number): number {
  const ist = now + IST_MS
  const dayIndex = Math.floor(ist / 86_400_000) // days since Thursday 1 Jan 1970
  const sinceMonday = (dayIndex + 3) % 7 // 1 Jan 1970 was a Thursday, so Monday is 3 days before day 0
  return (dayIndex - sinceMonday) * 86_400_000 - IST_MS
}

export const istWeekEnd = (now: number) => istWeekStart(now) + WEEK_MS

export interface WeeklyCall {
  user: string
  outcome: PredictOutcome
  points: number
  candleOpen: number
}

export interface WeeklyStanding {
  points: number
  /** 1-based rank among everyone with points this week; null when the user has none. */
  rank: number | null
  players: number
}

/** Points per user from calls settled this week, then the user's place: ties share the better rank. */
export function weeklyStanding(calls: WeeklyCall[], user: string, weekStart: number): WeeklyStanding {
  const totals = new Map<string, number>()
  for (const c of calls) {
    if (c.outcome === 'pending' || c.candleOpen < weekStart || c.candleOpen >= weekStart + WEEK_MS) continue
    totals.set(c.user, (totals.get(c.user) ?? 0) + c.points)
  }
  const ranked = [...totals.values()].filter((p) => p > 0)
  const points = totals.get(user) ?? 0
  return {
    players: ranked.length,
    points,
    rank: points > 0 ? 1 + ranked.filter((p) => p > points).length : null,
  }
}
