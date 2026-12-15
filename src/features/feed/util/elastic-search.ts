import type { FeedCard } from '@/shared/api/types'
import { readJson, writeJson } from '@/shared/storage'

export const POPULAR_SOLANA_SEARCHES = ['SOL', 'JUP', 'BONK', 'WIF', 'JitoSOL', 'WBTC', 'PENGU', 'TRUMP'] as const

/** Common names & search aliases mapped to canonical Solana symbols for instant fuzzy matching. */
const SYMBOL_ALIASES: Record<string, readonly string[]> = {
  BONK: ['bonk', 'dog', 'shiba'],
  BSOL: ['blaze', 'blazestake', 'sol'],
  DRIFT: ['drift', 'perp'],
  EURC: ['euro', 'circle', 'eur'],
  FARTCOIN: ['fart', 'fartcoin'],
  HNT: ['helium', 'iot', 'mobile'],
  INF: ['sanctum', 'infinity', 'lst'],
  JITOSOL: ['jito', 'jitosol', 'stake', 'sol'],
  JTO: ['jito', 'jto'],
  JUP: ['jupiter', 'jup', 'dex'],
  JUPSOL: ['jupiter', 'jupsol', 'stake', 'sol'],
  KMNO: ['kamino', 'kmno', 'lend'],
  MSOL: ['marinade', 'msol', 'stake', 'sol'],
  ORCA: ['orca', 'whirlpool'],
  PENGU: ['pudgy', 'penguin', 'pengu'],
  POPCAT: ['popcat', 'cat'],
  PYTH: ['pyth', 'oracle'],
  PYUSD: ['paypal', 'paxos', 'usd', 'stable'],
  RAY: ['raydium', 'ray'],
  RENDER: ['render', 'rndr', 'gpu', 'ai'],
  SOL: ['solana', 'sol', 'wsol', 'wrapped sol'],
  TRUMP: ['trump', 'official trump'],
  USDC: ['usd', 'dollar', 'circle', 'stable', 'usdc'],
  USDT: ['tether', 'usd', 'stable', 'usdt'],
  W: ['wormhole', 'bridge'],
  WBTC: ['bitcoin', 'btc', 'wbtc', 'wrapped btc'],
  WETH: ['ethereum', 'eth', 'ether', 'weth', 'wrapped eth'],
  WIF: ['dogwifhat', 'wif', 'hat'],
}

const RECENT_KEY = 'pulse.search.recent.v1'
const MAX_RECENT = 6

export function readRecentSearches(): string[] {
  const raw = readJson<unknown>(RECENT_KEY)
  if (!Array.isArray(raw)) return []
  return raw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, MAX_RECENT)
}

export function addRecentSearch(term: string): string[] {
  const clean = term.trim()
  if (!clean || clean.length > 24) return readRecentSearches()
  const prev = readRecentSearches().filter((x) => x.toLowerCase() !== clean.toLowerCase())
  const next = [clean, ...prev].slice(0, MAX_RECENT)
  writeJson(RECENT_KEY, next)
  return next
}

export function clearRecentSearches(): string[] {
  writeJson(RECENT_KEY, [])
  return []
}

/** Fast bounded Levenshtein distance for typo tolerance (returns > maxDist early). */
function editDistance(a: string, b: string, maxDist: number): number {
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > maxDist) return maxDist + 1
  const prev = new Array<number>(n + 1)
  const curr = new Array<number>(n + 1)
  for (let j = 0; j <= n; j++) prev[j] = j
  for (let i = 1; i <= m; i++) {
    curr[0] = i
    let rowMin = i
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const v = Math.min(prev[j]! + 1, curr[j - 1]! + 1, prev[j - 1]! + cost)
      curr[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > maxDist) return maxDist + 1
    for (let j = 0; j <= n; j++) prev[j] = curr[j]!
  }
  return prev[n]!
}

/** True when all characters of `needle` appear in order inside `haystack` (e.g. "jtsl" -> "jitosol"). */
function isSubsequence(needle: string, haystack: string): boolean {
  let i = 0
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (haystack[j] === needle[i]) i++
  }
  return i === needle.length
}

/**
 * Elastic relevance score for one Solana token card against a user query.
 * Returns 0 if the card does not match at all; higher scores rank first (Binance-style ranking).
 */
export function scoreTokenCard(card: FeedCard, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase()
  if (!q) return 0

  const sym = card.symbol.trim().toLowerCase()
  const name = card.name.trim().toLowerCase()
  const mint = card.mint.trim().toLowerCase()
  const aliases = SYMBOL_ALIASES[card.symbol.trim().toUpperCase()] ?? []

  let textScore = 0

  if (mint === q) {
    textScore = 1000
  } else if (q.length >= 6 && mint.startsWith(q)) {
    textScore = 800
  } else if (sym === q) {
    textScore = 650
  } else if (sym.startsWith(q)) {
    textScore = 440 - Math.min(60, (sym.length - q.length) * 8)
  } else if (aliases.some((a) => a === q)) {
    textScore = 420
  } else if (aliases.some((a) => a.startsWith(q))) {
    textScore = 340
  } else if (name.split(/\s+/).some((w) => w.startsWith(q))) {
    textScore = 280
  } else if (sym.includes(q)) {
    textScore = 220
  } else if (name.includes(q)) {
    textScore = 180
  } else if (q.length >= 2 && isSubsequence(q, sym)) {
    textScore = 145
  } else if (q.length >= 3) {
    const maxDist = q.length >= 5 ? 2 : 1
    const symDist = editDistance(q, sym, maxDist)
    const nameWordDist = Math.min(...name.split(/\s+/).map((w) => editDistance(q, w, maxDist)))
    const aliasDist = aliases.length > 0 ? Math.min(...aliases.map((a) => editDistance(q, a, maxDist))) : maxDist + 1
    const best = Math.min(symDist, nameWordDist, aliasDist)
    if (best <= maxDist) textScore = best === 1 ? 130 : 95
  }

  if (textScore === 0) return 0

  const liqBoost = card.liquidityUsd && card.liquidityUsd > 0 ? Math.min(80, Math.log10(card.liquidityUsd + 1) * 11) : 0
  const safetyBoost = card.label === 'safe' ? 30 : card.label === 'risky' ? 5 : card.label === 'danger' ? -25 : 0

  return textScore + liqBoost + safetyBoost
}

/** Deduplicates cards by mint and sorts by elastic relevance score + liquidity. */
export function rankElasticResults(cards: readonly FeedCard[], query: string, limit = 16): FeedCard[] {
  const byMint = new Map<string, FeedCard>()
  for (const c of cards) {
    const prev = byMint.get(c.mint)
    if (!prev || (c.liquidityUsd ?? 0) > (prev.liquidityUsd ?? 0)) {
      byMint.set(c.mint, c)
    }
  }

  const scored: { card: FeedCard; score: number }[] = []
  for (const card of byMint.values()) {
    const score = scoreTokenCard(card, query)
    if (score > 0) scored.push({ card, score })
  }

  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, limit).map((s) => s.card)
}
