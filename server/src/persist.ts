import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'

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

const nameOf = (file: string) => basename(file).replace(/\.json$/, '')
const headers = (key: string) => ({ apikey: key, 'content-type': 'application/json' })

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
  return 'supabase'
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

/** Send every changed store to Supabase. A failure keeps the store marked as changed, so the next flush retries it. */
export function flushPersistence(): Promise<void> {
  if (!remote) return Promise.resolve()
  flushing ??= (async () => {
    const { key, url } = remote as { key: string; url: string }
    try {
      for (const name of [...dirty]) {
        dirty.delete(name)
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
          if (response) console.error('supabase write failed', name, response.status)
          dirty.add(name)
          // Try again in a few seconds instead of waiting for the next change.
          timer ??= setTimeout(() => {
            timer = null
            void flushPersistence()
          }, 5000)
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
  cache.clear()
  dirty.clear()
  if (timer) clearTimeout(timer)
  timer = null
  flushing = null
}
