import type { PriceAlert } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import { MAX_PRICE_ALERTS_PER_USER } from '../rules/price-alerts'

const FILE = dataFile('price-alerts.json', process.env.PRICE_ALERTS_FILE)

let store: Record<string, PriceAlert[]> | null = null

function load(): Record<string, PriceAlert[]> {
  if (store) return store
  try {
    store = readJson<Record<string, PriceAlert[]>>(FILE)
  } catch {
    store = {}
  }
  return store
}

function save() {
  writeJson(FILE, load())
}

export function resetPriceAlertsStore() {
  store = {}
}

export function listPriceAlerts(user: string): PriceAlert[] {
  return [...(load()[user] ?? [])].sort((a, b) => b.createdAt - a.createdAt)
}

export function addPriceAlert(
  user: string,
  alert: PriceAlert,
): { ok: true; alert: PriceAlert } | { ok: false; reason: string } {
  const db = load()
  const current = db[user] ?? []
  if (current.length >= MAX_PRICE_ALERTS_PER_USER) {
    return { ok: false, reason: `You can have up to ${MAX_PRICE_ALERTS_PER_USER} price alerts.` }
  }
  db[user] = [alert, ...current]
  save()
  return { alert, ok: true }
}

export function updatePriceAlert(
  user: string,
  id: string,
  patch: (current: PriceAlert) => PriceAlert,
): PriceAlert | null {
  const db = load()
  const list = db[user]
  if (!list) return null
  const idx = list.findIndex((a) => a.id === id)
  if (idx < 0) return null
  const next = patch(list[idx]!)
  list[idx] = next
  save()
  return next
}

export function deletePriceAlert(user: string, id: string): boolean {
  const db = load()
  const list = db[user]
  if (!list) return false
  const filtered = list.filter((a) => a.id !== id)
  if (filtered.length === list.length) return false
  db[user] = filtered
  save()
  return true
}

export function allPriceAlertUsers(): string[] {
  return Object.keys(load())
}

/** Active spot mints across all users that have enabled price alerts. */
export function watchedPriceAlertMints(): string[] {
  const out = new Set<string>()
  for (const list of Object.values(load())) {
    for (const a of list) {
      if (a.enabled && a.kind === 'spot' && a.mint) out.add(a.mint)
    }
  }
  return [...out]
}
