import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { User } from '../api-types'

/**
 * Stand-in for the Postgres `users` table until the database is set up (P3 step 2): a JSON file next to the
 * server. Fine for one instance; replace with Drizzle later without touching callers.
 */
const FILE = dataFile('users.json', process.env.USERS_FILE)

let users: Record<string, User> | null = null

function load() {
  if (users) return users
  try {
    users = readJson<Record<string, User>>(FILE)
  } catch {
    users = {}
  }
  return users
}

function save() {
  writeJson(FILE, users)
}

export function findUser(wallet: string): User | null {
  return load()[wallet] ?? null
}

/** A Seeker owner, as Pulse can prove it on chain: holds a Genesis Token or a `.skr` name. */
export function isSeekerUser(wallet: string): boolean {
  const user = findUser(wallet)
  return Boolean(user && (user.isGenesis || user.skrName))
}

export function upsertUser(wallet: string): { isNew: boolean; user: User } {
  const existing = findUser(wallet)
  if (existing) return { isNew: false, user: existing }
  const user: User = { currency: 'USD', id: wallet, isGenesis: false, lossLimitUsd: null, skrName: null, wallet }
  load()[wallet] = user
  save()
  return { isNew: true, user }
}

export function updateUser(wallet: string, patch: Partial<Pick<User, 'currency' | 'lossLimitUsd'>>): User | null {
  const user = findUser(wallet)
  if (!user) return null
  const next = { ...user, ...patch }
  load()[wallet] = next
  save()
  return next
}

/** Genesis Token and `.skr` name, read from the chain at sign-in. Fields left out stay as they were. */
export function setSeekerIdentity(wallet: string, identity: Partial<Pick<User, 'isGenesis' | 'skrName'>>): User | null {
  const user = findUser(wallet)
  if (!user) return null
  const next = { ...user, ...identity }
  if (next.isGenesis === user.isGenesis && next.skrName === user.skrName) return user
  load()[wallet] = next
  save()
  return next
}

// ---- Follows (max 10 wallets per user) ----
export const MAX_FOLLOWS = 10
const FOLLOWS_FILE = FILE.replace(/users\.json$/, 'follows.json')
let follows: Record<string, string[]> | null = null

function loadFollows() {
  if (follows) return follows
  try {
    follows = readJson<Record<string, string[]>>(FOLLOWS_FILE)
  } catch {
    follows = {}
  }
  return follows
}

function saveFollows() {
  writeJson(FOLLOWS_FILE, follows)
}

export const listFollows = (user: string) => loadFollows()[user] ?? []

export function addFollow(user: string, wallet: string): { ok: boolean; list: string[] } {
  const list = listFollows(user)
  if (list.includes(wallet)) return { list, ok: true }
  if (list.length >= MAX_FOLLOWS) return { list, ok: false }
  const next = [...list, wallet]
  loadFollows()[user] = next
  saveFollows()
  return { list: next, ok: true }
}

export function removeFollow(user: string, wallet: string): string[] {
  const next = listFollows(user).filter((w) => w !== wallet)
  loadFollows()[user] = next
  saveFollows()
  return next
}
