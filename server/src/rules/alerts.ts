import type { AlertType } from '../api-types'

/** PRODUCT §7.4: N1 held token drop, N2 liquidity pull. Cooldown 30 min per token per type. */
export const DROP_PCT = -15
export const DROP_WINDOW_MS = 30 * 60_000
export const PULL_PCT = -30
export const COOLDOWN_MS = 30 * 60_000
export const MIN_HELD_USD = 1

export interface PriceSample {
  at: number
  price: number
}

/** Biggest fall from the highest price in the last 30 min to the latest one, when it is −15 % or worse. */
export function priceDrop(samples: PriceSample[], now: number): { minutes: number; pct: number } | null {
  const recent = samples.filter((s) => now - s.at <= DROP_WINDOW_MS)
  const latest = recent[recent.length - 1]
  if (!latest || recent.length < 2) return null
  let peak = recent[0]!
  for (const s of recent) if (s.price > peak.price) peak = s
  if (peak.at >= latest.at || peak.price <= 0) return null
  const pct = ((latest.price - peak.price) / peak.price) * 100
  if (pct > DROP_PCT) return null
  return { minutes: Math.max(1, Math.round((latest.at - peak.at) / 60_000)), pct }
}

export const liquidityPulled = (changePct: number | null) => changePct !== null && changePct <= PULL_PCT

const typesOf = (
  type: AlertType,
): ('drop' | 'pull' | 'tp' | 'sl' | 'follow' | 'summary' | 'whale_sell' | 'whale_buy')[] =>
  type === 'whale_sell' || type === 'whale_buy'
    ? [type]
    : type === 'morning_summary'
      ? ['summary']
      : type === 'followed_buy'
        ? ['follow']
        : type === 'held_drop'
          ? ['drop']
          : type === 'liquidity_pull'
            ? ['pull']
            : type === 'take_profit'
              ? ['tp']
              : type === 'stop_loss'
                ? ['sl']
                : ['drop', 'pull']

/** True when an earlier alert for this token already covered one of the wanted types less than 30 min ago. */
export function inCooldown(earlier: { at: number; type: AlertType }[], wanted: AlertType, now: number): boolean {
  const want = typesOf(wanted)
  return earlier.some((a) => now - a.at < COOLDOWN_MS && typesOf(a.type).some((t) => want.includes(t)))
}

const money = (usd: number) => `$${usd >= 100 ? Math.round(usd) : usd.toFixed(2).replace(/\.00$/, '')}`
const pct = (n: number) => `${Math.abs(Math.round(n))}%`

export function buildAlert(args: {
  drop: { minutes: number; pct: number } | null
  pullPct: number | null
  symbol: string
  valueUsd: number
}): { caption: string; title: string; type: AlertType } | null {
  const { drop, pullPct, symbol, valueUsd } = args
  const pulled = liquidityPulled(pullPct)
  const hold = `you hold ${money(valueUsd)}`
  if (drop && pulled && pullPct !== null) {
    return {
      caption: `Liquidity pulled ${pct(pullPct)} · ${hold}`,
      title: `$${symbol} −${pct(drop.pct)} in ${drop.minutes} min`,
      type: 'held_drop_liquidity_pull',
    }
  }
  if (drop) {
    return {
      caption: `Price fell from its 30-min high · ${hold}`,
      title: `$${symbol} −${pct(drop.pct)} in ${drop.minutes} min`,
      type: 'held_drop',
    }
  }
  if (pulled && pullPct !== null) {
    return {
      caption: `Pool liquidity down in the last hour · ${hold}`,
      title: `$${symbol} liquidity pulled ${pct(pullPct)}`,
      type: 'liquidity_pull',
    }
  }
  return null
}

/** N3 (D-08): a followed wallet's buy of at least $500, alerted within about a minute. */
export const MIN_FOLLOWED_BUY_USD = 500
/** Only buys this recent are alerted, so following a wallet never dumps old history on the person. */
export const FOLLOWED_BUY_WINDOW_MS = 10 * 60_000

const compactUsd = (n: number) =>
  n >= 1_000_000
    ? `$${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
    : n >= 1000
      ? `$${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`
      : `$${Math.round(n)}`

/** Over this share sold, copying means buying while the wallet is leaving (plan §08). */
export const SOLD_WARNING_PCT = 50

export function followedBuyAlert(args: {
  amountUsd: number
  latePct: number | null
  soldPct?: number | null
  symbol: string
  wallet: string
}) {
  const { amountUsd, latePct, soldPct, symbol, wallet } = args
  const rounded = latePct === null ? null : Math.round(Math.abs(latePct))
  const late =
    rounded === null
      ? 'Check the price before you buy'
      : rounded === 0
        ? 'Right at their entry'
        : `${rounded}% ${latePct !== null && latePct > 0 ? 'above' : 'below'} their entry`
  const sold =
    soldPct !== null && soldPct !== undefined && soldPct > SOLD_WARNING_PCT
      ? ` · ⚠ they've already sold ${Math.round(soldPct)}%`
      : ''
  return { caption: `${compactUsd(amountUsd)} · ${late}${sold}`, title: `${wallet} bought $${symbol}` }
}
