/** Per-pool liquidity snapshots so "liquidity down > 30% in 1 h" can be computed (PRODUCT §7.1, D-05). */
const WINDOW_MS = 70 * 60 * 1000
const MIN_SPAN_MS = 50 * 60 * 1000
const snapshots = new Map<string, { at: number; usd: number }[]>()

export function recordLiquidity(pool: string, usd: number, at = Date.now()) {
  const list = snapshots.get(pool) ?? []
  const last = list[list.length - 1]
  if (!last || at - last.at >= 30_000) list.push({ at, usd })
  while (list.length && at - list[0]!.at > WINDOW_MS) list.shift()
  snapshots.set(pool, list)
}

/** % change vs about an hour ago, or null while there is under ~50 min of history. */
export function liquidityChange1h(pool: string): number | null {
  const list = snapshots.get(pool)
  const oldest = list?.[0]
  const latest = list?.[list.length - 1]
  if (!oldest || !latest || oldest.usd <= 0 || latest.at - oldest.at < MIN_SPAN_MS) return null
  return ((latest.usd - oldest.usd) / oldest.usd) * 100
}

/** % change from about an hour ago to `usd` right now (a live reading not yet stored), or null under ~50 min of history. */
export function liquidityChangeLive(pool: string, usd: number, at = Date.now()): number | null {
  const oldest = snapshots.get(pool)?.[0]
  if (!oldest || oldest.usd <= 0 || at - oldest.at < MIN_SPAN_MS) return null
  return ((usd - oldest.usd) / oldest.usd) * 100
}
