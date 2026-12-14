import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

/**
 * One encrypted wallet backup per Google account. The blob is encrypted on the phone with the person's own
 * passphrase before it is sent, so the server stores bytes it cannot read.
 */
export interface WalletBackup {
  /** The wallet's public address, so the app can show which wallet it is before asking for the passphrase. */
  address: string
  blob: string
  updatedAt: string
}

const FILE = dataFile('wallet-backups.json', process.env.WALLET_BACKUPS_FILE)
let db: Record<string, WalletBackup> | null = null

function load(): Record<string, WalletBackup> {
  if (db) return db
  try {
    db = readJson<Record<string, WalletBackup>>(FILE)
  } catch {
    db = {}
  }
  return db
}

export const backupOf = (sub: string): WalletBackup | null => load()[sub] ?? null

export const backupOwnerOf = (address: string): string | null =>
  Object.entries(load()).find(([, entry]) => entry.address === address)?.[0] ?? null

export function saveBackup(sub: string, backup: Omit<WalletBackup, 'updatedAt'>): WalletBackup {
  const saved = { ...backup, updatedAt: new Date().toISOString() }
  load()[sub] = saved
  writeJson(FILE, db)
  return saved
}
