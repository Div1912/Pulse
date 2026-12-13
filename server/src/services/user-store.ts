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
  const user = load()[wallet]
  // Users saved before usernames existed have no `handle` field.
  return user ? { ...user, handle: user.handle ?? null } : null
}

/** A Seeker owner, as Pulse can prove it on chain: holds a Genesis Token or a `.skr` name. */
export function isSeekerUser(wallet: string): boolean {
  const user = findUser(wallet)
  return Boolean(user && (user.isGenesis || user.skrName))
}

export function upsertUser(wallet: string): { isNew: boolean; user: User } {
  const existing = findUser(wallet)
  if (existing) return { isNew: false, user: existing }
  const user: User = {
    currency: 'USD',
    handle: null,
    id: wallet,
    isGenesis: false,
    lossLimitUsd: null,
    skrName: null,
    wallet,
  }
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

// ---- Pulse usernames (name@pulse) ----
const HOLDS_FILE = FILE.replace(/users\.json$/, 'handle-holds.json')
/** Names someone left recently, kept for them for 30 days: name → { wallet, until }. */
let holds: Record<string, { until: number; wallet: string }> | null = null

function loadHolds() {
  if (holds) return holds
  try {
    holds = readJson<Record<string, { until: number; wallet: string }>>(HOLDS_FILE)
  } catch {
    holds = {}
  }
  return holds
}

export function walletOfHandle(name: string): string | null {
  for (const user of Object.values(load())) if (user.handle === name) return user.wallet
  return null
}

/** Whether `wallet` may take `name`: free, or already its own, or held for it. */
export function handleFreeFor(name: string, wallet: string, now = Date.now()): boolean {
  const owner = walletOfHandle(name)
  if (owner && owner !== wallet) return false
  const hold = loadHolds()[name]
  return !hold || hold.until < now || hold.wallet === wallet
}

/** Set the username. The old one is held for its owner for 30 days. Null when the user does not exist. */
export function setHandle(wallet: string, name: string, holdMs: number, now = Date.now()): User | null {
  const user = findUser(wallet)
  if (!user) return null
  if (user.handle && user.handle !== name) {
    loadHolds()[user.handle] = { until: now + holdMs, wallet }
    writeJson(HOLDS_FILE, holds)
  }
  if (loadHolds()[name]) {
    delete loadHolds()[name]
    writeJson(HOLDS_FILE, holds)
  }
  const next = { ...user, handle: name }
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
