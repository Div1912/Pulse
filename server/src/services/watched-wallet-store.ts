import type { WatchedWalletPref } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

export const MAX_WATCHED_WALLETS = 50
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const FILE = dataFile('watched-wallets.json', process.env.WATCHED_WALLETS_FILE)

interface WatchedDb {
  wallets: Record<string, string[]>
  prefs: Record<string, Record<string, WatchedWalletPref>>
}

let store: WatchedDb | null = null

function load(): WatchedDb {
  if (store) return store
  try {
    const raw = readJson<WatchedDb | Record<string, string[]>>(FILE)
    if (raw && typeof raw === 'object' && 'wallets' in raw && 'prefs' in raw) {
      store = { prefs: (raw as WatchedDb).prefs ?? {}, wallets: (raw as WatchedDb).wallets ?? {} }
    } else {
      store = { prefs: {}, wallets: (raw as Record<string, string[]>) ?? {} }
    }
  } catch {
    store = { prefs: {}, wallets: {} }
  }
  return store
}

function save() {
  writeJson(FILE, load())
}

export function resetWatchedWalletsStore() {
  store = { prefs: {}, wallets: {} }
}

export function sanitizeWallets(raw: unknown): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const w of raw) {
    if (typeof w !== 'string') continue
    const clean = w.trim()
    if (!BASE58.test(clean) || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
    if (out.length >= MAX_WATCHED_WALLETS) break
  }
  return out
}

export function getWatchedWallets(user: string): string[] {
  return [...(load().wallets[user] ?? [])]
}

export function getWatchedPrefs(user: string): WatchedWalletPref[] {
  const db = load()
  const wallets = db.wallets[user] ?? []
  const map = db.prefs[user] ?? {}
  return wallets.map(
    (address) => map[address] ?? { address, alertsEnabled: false, minUsd: 500, sides: 'both' as const },
  )
}

export function setWatchedWallets(user: string, wallets: readonly string[], merge = false): string[] {
  const db = load()
  const next = merge ? sanitizeWallets([...getWatchedWallets(user), ...wallets]) : sanitizeWallets(wallets)
  db.wallets[user] = next
  save()
  return next
}

export function setWatchedWalletPref(
  user: string,
  address: string,
  patch: Partial<Pick<WatchedWalletPref, 'alertsEnabled' | 'minUsd' | 'sides'>>,
): WatchedWalletPref | null {
  if (!BASE58.test(address)) return null
  const db = load()
  const currentWallets = db.wallets[user] ?? []
  if (!currentWallets.includes(address)) {
    db.wallets[user] = sanitizeWallets([address, ...currentWallets])
  }
  db.prefs[user] ??= {}
  const prev = db.prefs[user]![address] ?? { address, alertsEnabled: false, minUsd: 500, sides: 'both' as const }
  const minUsd =
    typeof patch.minUsd === 'number' && Number.isFinite(patch.minUsd) && patch.minUsd >= 1
      ? Math.min(1_000_000, Math.round(patch.minUsd))
      : prev.minUsd
  const sides = patch.sides === 'buy' || patch.sides === 'sell' || patch.sides === 'both' ? patch.sides : prev.sides
  const next: WatchedWalletPref = {
    address,
    alertsEnabled: typeof patch.alertsEnabled === 'boolean' ? patch.alertsEnabled : prev.alertsEnabled,
    minUsd,
    sides,
  }
  db.prefs[user]![address] = next
  save()
  return next
}

export function allWatchedAlertSubscribers(): { pref: WatchedWalletPref; user: string }[] {
  const db = load()
  const out: { pref: WatchedWalletPref; user: string }[] = []
  for (const [user, map] of Object.entries(db.prefs)) {
    for (const pref of Object.values(map)) {
      if (pref.alertsEnabled) out.push({ pref, user })
    }
  }
  return out
}
