import { randomUUID } from 'node:crypto'

import type { WatchDurationMin, WatchSession, WatchSnapshot, WatchStatus, WatchTarget } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

const FILE = dataFile('watch.json', process.env.WATCH_FILE)
const MAX_RECENT_PER_WALLET = 20
const RECENT_TTL_MS = 24 * 3_600_000

export interface StoredWatchSession extends WatchSession {
  lastPushAt: number
  lastPushedSnapshot: WatchSnapshot | null
  wallet: string
}

let db: Record<string, StoredWatchSession[]> | null = null

function load(): Record<string, StoredWatchSession[]> {
  if (db) return db
  try {
    db = readJson<Record<string, StoredWatchSession[]>>(FILE)
  } catch {
    db = {}
  }
  return db
}

function save() {
  writeJson(FILE, load())
}

export function resetWatchStore() {
  db = null
}

export function allWatchWallets(): string[] {
  return Object.keys(load()).filter((w) => (load()[w] ?? []).some((s) => s.status === 'active'))
}

export function watchesOf(wallet: string, nowMs = Date.now()): StoredWatchSession[] {
  const rows = load()[wallet] ?? []
  return rows.filter((s) => s.status === 'active' || nowMs - s.expiresAt <= RECENT_TTL_MS)
}

export function startOrRenewWatch(args: {
  durationMin: WatchDurationMin
  nowMs?: number
  snapshot: WatchSnapshot
  target: WatchTarget
  wallet: string
}): StoredWatchSession {
  const store = load()
  const nowMs = args.nowMs ?? Date.now()
  const expiresAt = nowMs + args.durationMin * 60_000
  const list = [...(store[args.wallet] ?? [])]
  const existingIdx = list.findIndex(
    (s) => s.status === 'active' && s.target.kind === args.target.kind && s.target.targetId === args.target.targetId,
  )
  if (existingIdx >= 0) {
    const prev = list[existingIdx]!
    const updated: StoredWatchSession = {
      ...prev,
      durationMin: args.durationMin,
      expiresAt,
      lastPushAt: nowMs,
      lastPushedSnapshot: args.snapshot,
      snapshot: args.snapshot,
      startedAt: nowMs,
      status: 'active',
      target: args.target,
    }
    list[existingIdx] = updated
    store[args.wallet] = list
    save()
    return updated
  }

  const created: StoredWatchSession = {
    durationMin: args.durationMin,
    expiresAt,
    id: randomUUID(),
    lastPushAt: nowMs,
    lastPushedSnapshot: args.snapshot,
    snapshot: args.snapshot,
    startedAt: nowMs,
    status: 'active',
    target: args.target,
    wallet: args.wallet,
  }
  const active = list.filter((s) => s.status === 'active')
  const ended = list.filter((s) => s.status !== 'active').slice(-(MAX_RECENT_PER_WALLET - 1))
  store[args.wallet] = [...ended, ...active, created]
  save()
  return created
}

export function updateWatchSession(
  wallet: string,
  id: string,
  patch: Partial<Pick<StoredWatchSession, 'lastPushAt' | 'lastPushedSnapshot' | 'snapshot' | 'status' | 'target'>>,
): StoredWatchSession | null {
  const store = load()
  const list = store[wallet]
  if (!list) return null
  const idx = list.findIndex((s) => s.id === id)
  if (idx < 0) return null
  const next: StoredWatchSession = { ...list[idx]!, ...patch }
  list[idx] = next
  save()
  return next
}

export function stopWatchSessions(wallet: string, idOrAll: string): WatchSession[] {
  const store = load()
  const list = store[wallet]
  if (!list) return []
  const changed: WatchSession[] = []
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i]!
    if (item.status !== 'active') continue
    if (idOrAll === 'all' || item.id === idOrAll) {
      const next: StoredWatchSession = { ...item, status: 'stopped' satisfies WatchStatus }
      list[i] = next
      changed.push(next)
    }
  }
  if (changed.length > 0) save()
  return changed
}
