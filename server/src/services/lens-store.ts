import type { LensCallerScore, LensEntryWatch, LensJournalEntry, LensShareSnapshot } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import { computeRMultiple } from '../rules/lens-journal'

const FILE = dataFile('lens.json', process.env.LENS_FILE)
const MAX_ENTRIES_PER_WALLET = 200
const MAX_SHARES = 1000
export const MIN_CALLER_RESOLVED = 5

interface LensDb {
  journals: Record<string, LensJournalEntry[]>
  shares: LensShareSnapshot[]
  watches?: Record<string, LensEntryWatch[]>
  weeklyOptOut?: Record<string, boolean>
}

let db: LensDb | null = null

function load(): LensDb {
  if (db) return db
  try {
    const parsed = readJson<LensDb>(FILE)
    db = {
      journals: parsed.journals ?? {},
      shares: Array.isArray(parsed.shares) ? parsed.shares : [],
      watches: parsed.watches ?? {},
      weeklyOptOut: parsed.weeklyOptOut ?? {},
    }
  } catch {
    db = { journals: {}, shares: [], watches: {}, weeklyOptOut: {} }
  }
  return db
}

function save() {
  writeJson(FILE, load())
}

export function resetLensStore() {
  db = { journals: {}, shares: [], watches: {}, weeklyOptOut: {} }
}

export function isWeeklyReportOptedOut(wallet: string): boolean {
  return Boolean(load().weeklyOptOut?.[wallet])
}

export function setWeeklyReportOptOut(wallet: string, optOut: boolean): boolean {
  const state = load()
  state.weeklyOptOut ??= {}
  state.weeklyOptOut[wallet] = optOut
  save()
  return optOut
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

/** L4: Watch-entry CRUD helpers (max 30 active watches per user). */
export function listEntryWatches(wallet: string): LensEntryWatch[] {
  return [...(load().watches?.[wallet] ?? [])].sort((a, b) => b.createdAt - a.createdAt)
}

export function addEntryWatch(wallet: string, watch: LensEntryWatch): LensEntryWatch {
  const state = load()
  state.watches ??= {}
  const list = state.watches[wallet] ?? []
  state.watches[wallet] = [...list.filter((w) => w.id !== watch.id), watch].slice(-30)
  save()
  return watch
}

export function updateEntryWatch(
  wallet: string,
  id: string,
  patch: (current: LensEntryWatch) => LensEntryWatch,
): LensEntryWatch | null {
  const state = load()
  const list = state.watches?.[wallet]
  if (!list) return null
  const idx = list.findIndex((w) => w.id === id)
  if (idx < 0) return null
  const updated = patch(list[idx]!)
  list[idx] = updated
  save()
  return updated
}

export function deleteEntryWatch(wallet: string, id: string): boolean {
  const state = load()
  const list = state.watches?.[wallet]
  if (!list) return false
  const next = list.filter((w) => w.id !== id)
  if (next.length === list.length) return false
  state.watches![wallet] = next
  save()
  return true
}

export function allActiveEntryWatches(): LensEntryWatch[] {
  const watches = load().watches ?? {}
  const out: LensEntryWatch[] = []
  for (const list of Object.values(watches)) {
    for (const w of list) if (w.active && w.firedAt === null) out.push(w)
  }
  return out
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
    const rSamples = decided
      .map((e) =>
        computeRMultiple({
          entryUsd: e.callerPlan.entryUsd ?? e.arrivalPriceUsd,
          exitUsd: e.callerPlan.exitUsd,
          pnlUsd: e.callerPlan.pnlUsd,
          riskBudgetUsd: e.riskBudgetUsd,
          side: e.draft.side,
          stopLossUsd: e.draft.stopLoss,
        }),
      )
      .filter((v): v is number => v !== null && Number.isFinite(v))
    const expectancyR =
      decided.length >= MIN_CALLER_RESOLVED && rSamples.length > 0
        ? Math.round((rSamples.reduce((a, b) => a + b, 0) / rSamples.length) * 100) / 100
        : null
    out.push({
      expectancyR,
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
