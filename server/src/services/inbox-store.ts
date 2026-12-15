import type { LensInboxItem, LensInboxStatus } from '../api-types'
import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

const FILE = dataFile('inbox.json', process.env.INBOX_FILE)
const MAX_ITEMS_PER_USER = 100
export const INBOX_TTL_MS = 48 * 60 * 60_000

let store: Record<string, LensInboxItem[]> | null = null

function load(): Record<string, LensInboxItem[]> {
  if (store) return store
  try {
    store = readJson<Record<string, LensInboxItem[]>>(FILE)
  } catch {
    store = {}
  }
  return store
}

function save() {
  writeJson(FILE, load())
}

export function resetInboxStore() {
  store = {}
}

export function listInbox(user: string, now = Date.now()): LensInboxItem[] {
  const list = load()[user] ?? []
  return list
    .map((item) => {
      if (item.status === 'new' && now - item.createdAt > INBOX_TTL_MS) {
        return { ...item, status: 'expired' as const }
      }
      return item
    })
    .sort((a, b) => b.createdAt - a.createdAt)
}

export function addInboxItem(user: string, item: LensInboxItem): LensInboxItem {
  const db = load()
  const prev = db[user] ?? []
  db[user] = [item, ...prev].slice(0, MAX_ITEMS_PER_USER)
  save()
  return item
}

export function updateInboxStatus(user: string, id: string, status: LensInboxStatus): LensInboxItem | null {
  const db = load()
  const list = db[user]
  if (!list) return null
  const idx = list.findIndex((x) => x.id === id)
  if (idx < 0) return null
  const next = { ...list[idx]!, status }
  list[idx] = next
  save()
  return next
}
