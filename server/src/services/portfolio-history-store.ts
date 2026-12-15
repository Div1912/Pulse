import type { PortfolioSnapshot } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

const FILE = dataFile('portfolio-history.json', process.env.PORTFOLIO_HISTORY_FILE)
const MAX_DAYS = 90

let store: Record<string, PortfolioSnapshot[]> | null = null

function load(): Record<string, PortfolioSnapshot[]> {
  if (store) return store
  try {
    store = readJson<Record<string, PortfolioSnapshot[]>>(FILE) ?? {}
  } catch {
    store = {}
  }
  return store
}

function save() {
  writeJson(FILE, load())
}

export function resetPortfolioHistoryStore() {
  store = {}
}

export function utcDayKey(atMs: number): string {
  return new Date(atMs).toISOString().slice(0, 10)
}

/** H1: Records (or updates today's) daily portfolio net-worth snapshot per wallet (max 90 days). */
export function recordPortfolioSnapshot(
  address: string,
  totalValueUsd: number,
  nowMs = Date.now(),
): PortfolioSnapshot[] {
  if (!Number.isFinite(totalValueUsd) || totalValueUsd < 0) return getPortfolioHistory(address)
  const db = load()
  const day = utcDayKey(nowMs)
  const list = [...(db[address] ?? [])]
  const rounded = Math.round(totalValueUsd * 100) / 100
  const idx = list.findIndex((p) => p.day === day)
  const snap: PortfolioSnapshot = { at: nowMs, day, totalValueUsd: rounded }
  if (idx >= 0) list[idx] = snap
  else list.push(snap)
  list.sort((a, b) => a.day.localeCompare(b.day))
  db[address] = list.slice(-MAX_DAYS)
  save()
  return db[address]!
}

export function getPortfolioHistory(address: string): PortfolioSnapshot[] {
  return [...(load()[address] ?? [])]
}
