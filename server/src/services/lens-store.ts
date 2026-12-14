import type { LensCallerScore, LensJournalEntry, LensShareSnapshot } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

const FILE = dataFile('lens.json', process.env.LENS_FILE)
const MAX_ENTRIES_PER_WALLET = 200
const MAX_SHARES = 1000
export const MIN_CALLER_RESOLVED = 5

interface LensDb {
  journals: Record<string, LensJournalEntry[]>
  shares: LensShareSnapshot[]
}

let db: LensDb | null = null

function load(): LensDb {
  if (db) return db
  try {
    const parsed = readJson<LensDb>(FILE)
    db = {
      journals: parsed.journals ?? {},
      shares: Array.isArray(parsed.shares) ? parsed.shares : [],
    }
  } catch {
    db = { journals: {}, shares: [] }
  }
  return db
}

function save() {
  writeJson(FILE, load())
}

export function resetLensStore() {
  db = { journals: {}, shares: [] }
}

export function journalOf(wallet: string): LensJournalEntry[] {
  return [...(load().journals[wallet] ?? [])].sort((a, b) => b.createdAt - a.createdAt)
}

export function addJournalEntry(wallet: string, entry: LensJournalEntry): LensJournalEntry {
  const state = load()
  const list = state.journals[wallet] ?? []
  state.journals[wallet] = [...list.filter((e) => e.id !== entry.id), entry].slice(-MAX_ENTRIES_PER_WALLET)
  save()
  return entry
}

export function updateJournalEntry(
  wallet: string,
  id: string,
  patch: (current: LensJournalEntry) => LensJournalEntry,
): LensJournalEntry | null {
  const state = load()
  const list = state.journals[wallet]
  if (!list) return null
  const idx = list.findIndex((e) => e.id === id)
  if (idx < 0) return null
  const updated = patch(list[idx]!)
  list[idx] = updated
  save()
  return updated
}

export function allLensWallets(): string[] {
  return Object.keys(load().journals)
}

export function saveShareSnapshot(snapshot: LensShareSnapshot): LensShareSnapshot {
  const state = load()
  state.shares = [...state.shares.filter((s) => s.id !== snapshot.id), snapshot].slice(-MAX_SHARES)
  save()
  return snapshot
}

export function findShareSnapshot(id: string): LensShareSnapshot | null {
  return load().shares.find((s) => s.id === id) ?? null
}

function medianOf(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid]! : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2
}

/** Private per-user caller accountability stats from their own imported setups. */
export function buildCallerScorecards(entries: LensJournalEntry[]): LensCallerScore[] {
  const groups = new Map<string, LensJournalEntry[]>()
  for (const e of entries) {
    const tag = e.draft.sourceTag?.trim()
    if (!tag) continue
    const list = groups.get(tag) ?? []
    list.push(e)
    groups.set(tag, list)
  }

  const out: LensCallerScore[] = []
  for (const [sourceTag, list] of groups) {
    const importedCount = list.length
    const lateCount = list.filter((e) => e.wasLateAtImport).length
    const rrs = list.map((e) => e.arrivalRR).filter((v): v is number => v !== null && Number.isFinite(v))
    const decided = list.filter((e) => e.callerPlan.state === 'tp' || e.callerPlan.state === 'sl')
    const wins = decided.filter((e) => e.callerPlan.state === 'tp').length
    out.push({
      importedCount,
      lateSharePct: Math.round((lateCount / importedCount) * 100),
      medianImportRR: medianOf(rrs),
      resolvedCount: decided.length,
      sourceTag,
      winPct: decided.length >= MIN_CALLER_RESOLVED ? Math.round((wins / decided.length) * 100) : null,
    })
  }

  return out.sort((a, b) => b.importedCount - a.importedCount)
}
