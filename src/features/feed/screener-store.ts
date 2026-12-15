import { atom } from 'nanostores'

import type { FeedCard, ScreenerFilter } from '@/shared/api/types'
import { readJson, writeJson } from '@/shared/storage'

const KEY = 'pulse.screener.filter.v1'

export const DEFAULT_SCREENER_FILTER: ScreenerFilter = {
  maxLiquidityUsd: null,
  minChange1hPct: null,
  minLiquidityUsd: null,
  safety: 'all',
  sort: 'default',
}

export const $screenerFilter = atom<ScreenerFilter>({
  ...DEFAULT_SCREENER_FILTER,
  ...(readJson<ScreenerFilter>(KEY) ?? {}),
})

export function saveScreenerFilter(next: ScreenerFilter) {
  const clean: ScreenerFilter = { ...DEFAULT_SCREENER_FILTER, ...next }
  $screenerFilter.set(clean)
  writeJson(KEY, clean)
  return clean
}

export function resetScreenerFilter() {
  return saveScreenerFilter(DEFAULT_SCREENER_FILTER)
}

export function isScreenerActive(f: ScreenerFilter): boolean {
  return Boolean(
    (f.minLiquidityUsd !== null && f.minLiquidityUsd !== undefined) ||
    (f.maxLiquidityUsd !== null && f.maxLiquidityUsd !== undefined) ||
    (f.minChange1hPct !== null && f.minChange1hPct !== undefined) ||
    (f.safety && f.safety !== 'all') ||
    (f.sort && f.sort !== 'default'),
  )
}

export function applyClientScreener(cards: readonly FeedCard[], f: ScreenerFilter): FeedCard[] {
  const filtered = cards.filter((card) => {
    if (f.minLiquidityUsd !== null && f.minLiquidityUsd !== undefined) {
      if (card.liquidityUsd === null || card.liquidityUsd < f.minLiquidityUsd) return false
    }
    if (f.maxLiquidityUsd !== null && f.maxLiquidityUsd !== undefined) {
      if (card.liquidityUsd === null || card.liquidityUsd > f.maxLiquidityUsd) return false
    }
    if (f.minChange1hPct !== null && f.minChange1hPct !== undefined) {
      if (card.change1hPct === null || card.change1hPct < f.minChange1hPct) return false
    }
    if (f.safety === 'safe' && card.label !== 'safe') return false
    if (f.safety === 'safe_risky' && card.label !== 'safe' && card.label !== 'risky') return false
    return true
  })
  if (!f.sort || f.sort === 'default') return filtered
  return [...filtered].sort((a, b) => {
    if (f.sort === 'liquidity') return (b.liquidityUsd ?? -1) - (a.liquidityUsd ?? -1)
    if (f.sort === 'change1h') return (b.change1hPct ?? -Infinity) - (a.change1hPct ?? -Infinity)
    if (f.sort === 'score') return (b.score ?? -1) - (a.score ?? -1)
    return 0
  })
}
