import { randomUUID } from 'node:crypto'

import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { AlertType, SafetyLabel } from '../api-types'

/** Alerts, push tokens and alert state. With Supabase on they live in the `alerts`, `push_tokens` and `alert_state` tables (persist-tables.ts). */
const FILE = dataFile('alerts.json', process.env.ALERTS_FILE)
const KEEP_MS = 7 * 24 * 60 * 60_000

export interface StoredAlert {
  id: string
  user: string
  type: AlertType
  mint: string
  symbol: string
  title: string
  caption: string
  at: number
  readAt: number | null
  label?: SafetyLabel | null
}

interface Db {
  /** Wallets that turned alerts on; the push token is null when the build cannot receive pushes. */
  enabled: Record<
    string,
    { pushToken: string | null; drop?: boolean; pull?: boolean; followed?: boolean; summary?: boolean }
  >
  alerts: StoredAlert[]
  /** Followed-wallet buys already alerted, per user, newest last. */
  seen?: Record<string, string[]>
  /** IST day of the last morning summary sent, per user. */
  summaryDay?: Record<string, string>
}

let db: Db | null = null

function load(): Db {
  if (db) return db
  try {
    db = readJson<Db>(FILE)
  } catch {
    db = { alerts: [], enabled: {} }
  }
  return db
}

function save() {
  writeJson(FILE, db)
}

export const isEnabled = (user: string) => user in load().enabled
export const watchedUsers = () => Object.keys(load().enabled)
export const pushTokenOf = (user: string) => load().enabled[user]?.pushToken ?? null

export function enableAlerts(user: string, pushToken: string | null) {
  const existing = load().enabled[user]
  load().enabled[user] = { ...existing, pushToken: pushToken ?? existing?.pushToken ?? null }
  save()
}

/** Firebase said this token is gone (app uninstalled): stop pushing to it. Alerts still land in the inbox. */
export function forgetPushToken(token: string) {
  let changed = false
  for (const entry of Object.values(load().enabled)) {
    if (entry.pushToken === token) {
      entry.pushToken = null
      changed = true
    }
  }
  if (changed) save()
}

/** Held-token drop (N1) and liquidity pull (N2) switches; both on until the user turns one off. */
export const alertPrefs = (user: string) => ({
  drop: load().enabled[user]?.drop !== false,
  pull: load().enabled[user]?.pull !== false,
  followed: load().enabled[user]?.followed !== false,
  summary: load().enabled[user]?.summary !== false,
})

export function setAlertPrefs(
  user: string,
  patch: { drop?: boolean; pull?: boolean; followed?: boolean; summary?: boolean },
) {
  const entry = load().enabled[user]
  if (!entry) return
  if (typeof patch.drop === 'boolean') entry.drop = patch.drop
  if (typeof patch.pull === 'boolean') entry.pull = patch.pull
  if (typeof patch.followed === 'boolean') entry.followed = patch.followed
  if (typeof patch.summary === 'boolean') entry.summary = patch.summary
  save()
}

export function disableAlerts(user: string) {
  delete load().enabled[user]
  save()
}

export function addAlert(alert: Omit<StoredAlert, 'id' | 'readAt'>): StoredAlert {
  const stored: StoredAlert = { ...alert, id: randomUUID(), readAt: null }
  const d = load()
  d.alerts.push(stored)
  d.alerts = d.alerts.filter((a) => Date.now() - a.at <= KEEP_MS)
  save()
  return stored
}

export const recentFor = (user: string, mint: string) => load().alerts.filter((a) => a.user === user && a.mint === mint)

/** Last 7 days, newest first. */
export const listAlerts = (user: string) =>
  load()
    .alerts.filter((a) => a.user === user && Date.now() - a.at <= KEEP_MS)
    .sort((a, b) => b.at - a.at)

export function markAllRead(user: string) {
  const now = Date.now()
  for (const a of load().alerts) if (a.user === user && a.readAt === null) a.readAt = now
  save()
}

const SEEN_KEEP = 300

export const hasSeenBuy = (user: string, key: string) => load().seen?.[user]?.includes(key) ?? false

export function markSeenBuy(user: string, key: string) {
  const d = load()
  d.seen ??= {}
  const list = (d.seen[user] ??= [])
  list.push(key)
  if (list.length > SEEN_KEEP) list.splice(0, list.length - SEEN_KEEP)
  save()
}

export const lastSummaryDay = (user: string) => load().summaryDay?.[user] ?? null

export function markSummaryDay(user: string, day: string) {
  const d = load()
  d.summaryDay ??= {}
  d.summaryDay[user] = day
  save()
}
