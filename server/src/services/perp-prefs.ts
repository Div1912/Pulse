import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

/** Per-wallet perps settings that the server enforces. */
export interface PerpPrefs {
  /** Monthly cap on Phoenix fees in USD; null = no budget. */
  feeBudgetUsd: number | null
  /** How Smart and Pro open positions; Protect always uses market orders. */
  execution: 'market' | 'limit'
}

const FILE = dataFile('perp-prefs.json', process.env.PERP_PREFS_FILE)
const DEFAULT: PerpPrefs = { execution: 'market', feeBudgetUsd: null }

let db: Record<string, PerpPrefs> | null = null

function load(): Record<string, PerpPrefs> {
  if (db) return db
  try {
    db = readJson<Record<string, PerpPrefs>>(FILE)
  } catch {
    db = {}
  }
  return db
}

export const perpPrefsOf = (wallet: string): PerpPrefs => ({ ...DEFAULT, ...load()[wallet] })

export function setPerpPrefs(wallet: string, patch: Partial<PerpPrefs>): PerpPrefs {
  const next = { ...perpPrefsOf(wallet), ...patch }
  load()[wallet] = next
  writeJson(FILE, db)
  return next
}
