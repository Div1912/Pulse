import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

/**
 * Which wallet belongs to which Google account, so a returning person is recognised after Google sign-in even when
 * their wallet lives in Phantom or Solflare (those have no backup for us to find). Both sides were proven: Google
 * by its token, the wallet by its Sign-in-with-Solana session.
 */
const FILE = dataFile('google-links.json', process.env.GOOGLE_LINKS_FILE)
let db: Record<string, string> | null = null

function load(): Record<string, string> {
  if (db) return db
  try {
    db = readJson<Record<string, string>>(FILE)
  } catch {
    db = {}
  }
  return db
}

export const linkedWallet = (sub: string): string | null => load()[sub] ?? null
export const linkedGoogle = (wallet: string): string | null =>
  Object.entries(load()).find(([, address]) => address === wallet)?.[0] ?? null

export function linkWallet(sub: string, wallet: string) {
  load()[sub] = wallet
  writeJson(FILE, db)
}
