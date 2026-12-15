import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

export const MAX_WATCHLIST_MINTS = 100
const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const FILE = dataFile('watchlist.json', process.env.WATCHLIST_FILE)

let store: Record<string, string[]> | null = null

function load(): Record<string, string[]> {
  if (store) return store
  try {
    store = readJson<Record<string, string[]>>(FILE)
  } catch {
    store = {}
  }
  return store
}

function save() {
  writeJson(FILE, load())
}

export function resetWatchlistStore() {
  store = {}
}

export function sanitizeMints(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') continue
    const m = item.trim()
    if (!MINT_RE.test(m) || seen.has(m)) continue
    seen.add(m)
    out.push(m)
    if (out.length >= MAX_WATCHLIST_MINTS) break
  }
  return out
}

export function mergeMints(primary: readonly string[], secondary: readonly string[]): string[] {
  return sanitizeMints([...primary, ...secondary])
}

export function getWatchlist(user: string): string[] {
  return [...(load()[user] ?? [])]
}

export function setWatchlist(user: string, mints: readonly string[]): string[] {
  const clean = sanitizeMints(mints)
  load()[user] = clean
  save()
  return clean
}
