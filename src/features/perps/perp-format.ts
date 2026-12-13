/** Prices: more digits for small numbers, so a $0.0042 market still shows its moves. */
export function formatPerpPrice(n: number | null) {
  if (n === null || !Number.isFinite(n)) return '—'
  if (n >= 1000) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  if (n >= 1) return `$${n.toFixed(n >= 100 ? 2 : 3)}`
  return `$${n.toPrecision(4)}`
}

/** Funding per interval as a percentage with its sign, e.g. "+0.0100% / 1h". Unknown units show a dash. */
export function formatFunding(fraction: number | null, hours: number) {
  if (fraction === null) return '—'
  const pct = fraction * 100
  return `${pct >= 0 ? '+' : '−'}${Math.abs(pct).toFixed(4)}% / ${hours === 1 ? '1h' : `${hours}h`}`
}

export const signedPct = (n: number | null) => (n === null ? '—' : `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(2)}%`)
