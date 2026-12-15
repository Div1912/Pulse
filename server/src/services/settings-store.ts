import type { SyncedSettingEntry, SyncedSettingsPayload } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

const FILE = dataFile('settings.json', process.env.SETTINGS_FILE)
const ALLOWED_KEYS: readonly (keyof SyncedSettingsPayload)[] = [
  'buyPresets',
  'tradeSettings',
  'screenerFilter',
  'lensRiskBudgetUsd',
]

let store: Record<string, SyncedSettingsPayload> | null = null

function load(): Record<string, SyncedSettingsPayload> {
  if (store) return store
  try {
    store = readJson<Record<string, SyncedSettingsPayload>>(FILE)
  } catch {
    store = {}
  }
  return store
}

function save() {
  writeJson(FILE, load())
}

export function resetSettingsStore() {
  store = {}
}

/** Per-key last-write-wins merge so multi-device edits never clobber newer keys (C3). */
export function mergeSyncedSettings(
  existing: SyncedSettingsPayload,
  incoming: Partial<SyncedSettingsPayload>,
): SyncedSettingsPayload {
  const next: SyncedSettingsPayload = { ...existing }
  for (const key of ALLOWED_KEYS) {
    const inc = incoming[key] as SyncedSettingEntry | undefined
    if (!inc || typeof inc !== 'object' || typeof inc.updatedAt !== 'number' || !Number.isFinite(inc.updatedAt)) {
      continue
    }
    const cur = existing[key] as SyncedSettingEntry | undefined
    if (!cur || inc.updatedAt >= cur.updatedAt) {
      ;(next as Record<string, SyncedSettingEntry>)[key] = { updatedAt: inc.updatedAt, value: inc.value }
    }
  }
  return next
}

export function getSettings(user: string): SyncedSettingsPayload {
  return { ...(load()[user] ?? {}) }
}

export function putSettings(user: string, incoming: Partial<SyncedSettingsPayload>): SyncedSettingsPayload {
  const db = load()
  const merged = mergeSyncedSettings(db[user] ?? {}, incoming)
  db[user] = merged
  save()
  return merged
}
