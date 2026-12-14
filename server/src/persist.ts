import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

import { diffRows, TABLE_STORES, type Row } from './persist-tables'

/**
 * Where the stores keep their data. With SUPABASE_URL and SUPABASE_SECRET_KEY set, every store is one row of the
 * `kv` table (name, data jsonb), read once at start-up and written back shortly after each change. Without them the
 * stores use JSON files, as before. The server is one process, so the in-memory copy is the source of truth.
 */
const FLUSH_DELAY_MS = 400

let remote: { key: string; url: string } | null = null
const cache = new Map<string, unknown>()
const dirty = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
let flushing: Promise<void> | null = null
/** True when the follows / push-token / alert tables exist; then those stores live there instead of in `kv`. */
let tablesReady = false
/** Last rows written per table (id → JSON), so a flush only sends what changed. */
const snapshots = new Map<string, Map<string, string>>()
const PAGE = 1000

const nameOf = (file: string) => basename(file).replace(/\.json$/, '')
const headers = (key: string): Record<string, string> => ({
  apikey: key,
  // Legacy service_role JWTs require Bearer auth alongside apikey for PostgREST to bypass RLS.
  ...(key.startsWith('eyJ') ? { authorization: `Bearer ${key}` } : {}),
  'content-type': 'application/json',
})

/** Load every store from Supabase. Throws when it is configured but cannot be read: starting empty would lose data. */
export async function startPersistence(): Promise<'supabase' | 'files'> {
  const url = process.env.SUPABASE_URL?.replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY
  if (!url || !key) return 'files'

  const response = await fetch(`${url}/rest/v1/kv?select=name,data`, {
    headers: headers(key),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) {
    throw new Error(
      `Supabase answered ${response.status} for the kv table. Run the SQL in docs/RELEASE.md (create table kv) and check SUPABASE_SECRET_KEY.`,
    )
  }
  cache.clear()
  for (const row of (await response.json()) as { name: string; data: unknown }[]) cache.set(row.name, row.data)
  remote = { key, url }
  await loadTables(url, key)
  return 'supabase'
}

async function readTable(url: string, key: string, table: string): Promise<Row[] | null> {
  const rows: Row[] = []
  for (let offset = 0; ; offset += PAGE) {
    const response = await fetch(`${url}/rest/v1/${table}?select=*&order=id&limit=${PAGE}&offset=${offset}`, {
      headers: headers(key),
      signal: AbortSignal.timeout(15_000),
    }).catch(() => null)
    if (!response?.ok) return null
    const page = (await response.json()) as Row[]
    rows.push(...page)
    if (page.length < PAGE) return rows
  }
}

/** Follows, push tokens and alert state from their own tables; a database without them keeps using `kv`. */
async function loadTables(url: string, key: string) {
  tablesReady = false
  snapshots.clear()
  const loaded = new Map<string, Record<string, Row[]>>()
  for (const [name, codec] of Object.entries(TABLE_STORES)) {
    const rows: Record<string, Row[]> = {}
    for (const table of codec.tables) {
      const read = await readTable(url, key, table)
      if (!read) {
        console.log(`Storage: table ${table} not found, so follows and alerts stay in kv (run server/supabase.sql)`)
        return
      }
      rows[table] = read
    }
    loaded.set(name, rows)
  }
  tablesReady = true
  for (const [name, rows] of loaded) {
    const codec = TABLE_STORES[name]!
    if (!codec.empty(rows)) {
      const data = codec.decode(rows)
      cache.set(name, data)
      // Snapshot what Pulse itself would write, so database-only columns never count as a change.
      const encoded = codec.encode(data)
      for (const table of codec.tables) {
        snapshots.set(table, new Map((encoded[table] ?? []).map((r) => [r.id, JSON.stringify(r)])))
      }
    } else if (cache.has(name)) {
      // First start with the tables: move the kv copy over.
      dirty.add(name)
    }
  }
}

async function send(url: string, key: string, path: string, init: RequestInit): Promise<boolean> {
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers(key), prefer: 'resolution=merge-duplicates,return=minimal' },
    signal: AbortSignal.timeout(15_000),
  }).catch((error: unknown) => {
    console.error('supabase write failed', path.split('?')[0], error)
    return null
  })
  if (response && !response.ok) console.error('supabase write failed', path.split('?')[0], response.status)
  return Boolean(response?.ok)
}

/** Write one table-backed store: upsert changed rows, delete removed ones. */
async function flushTables(name: string, url: string, key: string): Promise<boolean> {
  const codec = TABLE_STORES[name]!
  const encoded = codec.encode(cache.get(name))
  for (const table of codec.tables) {
    const before = snapshots.get(table) ?? new Map<string, string>()
    const after = encoded[table] ?? []
    const { remove, upsert } = diffRows(before, after)
    for (let i = 0; i < upsert.length; i += 500) {
      const ok = await send(url, key, `${table}?on_conflict=id`, {
        body: JSON.stringify(upsert.slice(i, i + 500)),
        method: 'POST',
      })
      if (!ok) return false
    }
    for (let i = 0; i < remove.length; i += 100) {
      const ids = remove
        .slice(i, i + 100)
        .map((id) => `"${id.replace(/"/g, '\\"')}"`)
        .join(',')
      const ok = await send(url, key, `${table}?id=in.(${encodeURIComponent(ids)})`, { method: 'DELETE' })
      if (!ok) return false
    }
    snapshots.set(table, new Map(after.map((r) => [r.id, JSON.stringify(r)])))
  }
  return true
}

/** The stored data for a store file, or throws when there is none yet (the store then starts empty). */
export function readJson<T>(file: string): T {
  if (remote) {
    const name = nameOf(file)
    if (!cache.has(name)) throw new Error(`no stored data for ${name}`)
    return cache.get(name) as T
  }
  return JSON.parse(readFileSync(file, 'utf8')) as T
}

export function writeJson(file: string, data: unknown) {
  if (!remote) {
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(data, null, 2))
    return
  }
  const name = nameOf(file)
  cache.set(name, data)
  dirty.add(name)
  timer ??= setTimeout(() => {
    timer = null
    void flushPersistence()
  }, FLUSH_DELAY_MS)
}

async function writeKvRow(url: string, key: string, name: string): Promise<boolean> {
  const response = await fetch(`${url}/rest/v1/kv?on_conflict=name`, {
    body: JSON.stringify([{ data: cache.get(name), name, updated_at: new Date().toISOString() }]),
    headers: { ...headers(key), prefer: 'resolution=merge-duplicates,return=minimal' },
    method: 'POST',
    signal: AbortSignal.timeout(15_000),
  }).catch((error: unknown) => {
    console.error('supabase write failed', name, error)
    return null
  })
  if (!response?.ok) {
    if (response) {
      const detail = typeof response.text === 'function' ? (await response.text().catch(() => '')).slice(0, 200) : ''
      console.error('supabase write failed', name, response.status, detail)
    }
    return false
  }
  return true
}

/**
 * Immediately persists one `kv` store (e.g. `users`, `google-links`, `wallet-backups`) to Supabase with one retry.
 * Returns true when confirmed written (or in local file mode), false if Supabase rejected or timed out.
 */
export async function flushStoreNow(name: string): Promise<boolean> {
  if (!remote) return true
  if (!cache.has(name)) return true
  const { key, url } = remote
  dirty.delete(name)
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await writeKvRow(url, key, name)) {
      console.log(`supabase saved ${name}`)
      return true
    }
    if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 300))
  }
  dirty.add(name)
  timer ??= setTimeout(() => {
    timer = null
    void flushPersistence()
  }, 5000)
  return false
}

/** Send every changed store to Supabase. A failure keeps the store marked as changed, so the next flush retries it. */
export function flushPersistence(): Promise<void> {
  if (!remote) return Promise.resolve()
  flushing ??= (async () => {
    const { key, url } = remote as { key: string; url: string }
    try {
      while (dirty.size > 0) {
        let failed = false
        for (const name of [...dirty]) {
          dirty.delete(name)
          if (tablesReady && TABLE_STORES[name]) {
            if (!(await flushTables(name, url, key))) {
              dirty.add(name)
              failed = true
            }
            continue
          }
          if (!(await writeKvRow(url, key, name))) {
            dirty.add(name)
            failed = true
          }
        }
        if (failed) {
          // Try again in a few seconds instead of spinning immediately.
          timer ??= setTimeout(() => {
            timer = null
            void flushPersistence()
          }, 5000)
          break
        }
      }
    } finally {
      flushing = null
    }
  })()
  return flushing
}

/** For tests: forget everything and go back to files. */
export function resetPersistence() {
  remote = null
  tablesReady = false
  snapshots.clear()
  cache.clear()
  dirty.clear()
  if (timer) clearTimeout(timer)
  timer = null
  flushing = null
}
