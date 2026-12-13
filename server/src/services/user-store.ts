import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { User } from '../api-types'

/**
 * Stand-in for the Postgres `users` table until the database is set up (P3 step 2): a JSON file next to the
 * server. Fine for one instance; replace with Drizzle later without touching callers.
 */
const FILE = process.env.USERS_FILE ?? fileURLToPath(new URL('../../data/users.json', import.meta.url))

let users: Record<string, User> | null = null

function load() {
  if (users) return users
  try {
    users = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, User>
  } catch {
    users = {}
  }
  return users
}

function save() {
  mkdirSync(dirname(FILE), { recursive: true })
  writeFileSync(FILE, JSON.stringify(users, null, 2))
}

export function findUser(wallet: string): User | null {
  return load()[wallet] ?? null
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

// ---- Follows (max 10 wallets per user) ----
export const MAX_FOLLOWS = 10
const FOLLOWS_FILE = FILE.replace(/users\.json$/, 'follows.json')
let follows: Record<string, string[]> | null = null

function loadFollows() {
  if (follows) return follows
  try {
    follows = JSON.parse(readFileSync(FOLLOWS_FILE, 'utf8')) as Record<string, string[]>
  } catch {
    follows = {}
  }
  return follows
}

function saveFollows() {
  mkdirSync(dirname(FOLLOWS_FILE), { recursive: true })
  writeFileSync(FOLLOWS_FILE, JSON.stringify(follows, null, 2))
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
