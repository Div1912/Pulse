import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import { backupOf, backupOwnerOf } from './wallet-backup-store'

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

/** Enforces strict 1:1 ownership between a Google `sub` and a Solana wallet across links and wallet backups. */
export function validateGoogleWalletBinding(
  sub: string,
  wallet: string,
): { code: 'account_has_wallet' | 'wallet_has_account'; message: string; ok: false } | { ok: true } {
  const boundWallet = backupOf(sub)?.address ?? linkedWallet(sub)
  if (boundWallet && boundWallet !== wallet) {
    return {
      code: 'account_has_wallet',
      message: 'This Google account is already bound to a different wallet.',
      ok: false,
    }
  }
  const existingOwner = linkedGoogle(wallet) ?? backupOwnerOf(wallet)
  if (existingOwner && existingOwner !== sub) {
    return {
      code: 'wallet_has_account',
      message: 'This wallet already belongs to another Google account.',
      ok: false,
    }
  }
  return { ok: true }
}

export function linkWallet(sub: string, wallet: string) {
  if (load()[sub] === wallet) return
  load()[sub] = wallet
  writeJson(FILE, db)
}
