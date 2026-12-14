import { afterEach, describe, expect, it, vi } from 'vitest'

import { flushPersistence, readJson, resetPersistence, startPersistence, writeJson } from './persist'

afterEach(() => {
  resetPersistence()
  vi.unstubAllGlobals()
  delete process.env.SUPABASE_URL
  delete process.env.SUPABASE_SECRET_KEY
})

const ok = (body: unknown = []) => ({ json: () => Promise.resolve(body), ok: true, status: 200 })

describe('persistence', () => {
  it('uses files when Supabase is not configured', async () => {
    expect(await startPersistence()).toBe('files')
  })

  it('loads stores from the kv table and writes changes back with the secret key', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co/'
    process.env.SUPABASE_SECRET_KEY = 'sb_secret_test'
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok([{ data: { a: 1 }, name: 'users' }]))
      .mockResolvedValue(ok())
    vi.stubGlobal('fetch', fetchMock)

    expect(await startPersistence()).toBe('supabase')
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://example.supabase.co/rest/v1/kv?select=name,data')
    expect(readJson('/any/where/users.json')).toEqual({ a: 1 })
    expect(() => readJson('/any/where/alerts.json')).toThrow()

    writeJson('/any/where/trades.json', { trades: [] })
    await flushPersistence()
    const [url, init] = fetchMock.mock.calls.at(-1) as [string, { body: string; headers: Record<string, string> }]
    expect(url).toBe('https://example.supabase.co/rest/v1/kv?on_conflict=name')
    expect(init.headers.apikey).toBe('sb_secret_test')
    expect(init.headers.authorization).toBeUndefined()
    expect(JSON.parse(init.body)[0]).toMatchObject({ data: { trades: [] }, name: 'trades' })
  })

  it('sends Authorization Bearer when SUPABASE_SECRET_KEY is a service_role JWT', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SECRET_KEY = 'eyJhbGciOiJIUzI1NiJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.sig'
    const fetchMock = vi.fn().mockResolvedValue(ok([]))
    vi.stubGlobal('fetch', fetchMock)

    await startPersistence()
    const [, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string> }]
    expect(init.headers.apikey).toBe(process.env.SUPABASE_SECRET_KEY)
    expect(init.headers.authorization).toBe(`Bearer ${process.env.SUPABASE_SECRET_KEY}`)
  })

  it('refuses to start empty when Supabase is configured but unreadable', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SECRET_KEY = 'x'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    await expect(startPersistence()).rejects.toThrow(/kv table/)
  })

  it('keeps a failed write to retry', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SECRET_KEY = 'x'
    let writes = 0
    const fetchMock = vi.fn((url: string, init?: { method?: string }) => {
      if (init?.method !== 'POST') return Promise.resolve(url.includes('/kv?') ? ok() : { ok: false, status: 404 })
      writes += 1
      return Promise.resolve(writes === 1 ? { ok: false, status: 500 } : ok())
    })
    vi.stubGlobal('fetch', fetchMock)
    await startPersistence()
    writeJson('/x/trades.json', [1])
    await flushPersistence()
    await flushPersistence()
    expect(writes).toBe(2) // failed write, retried write
  })
})

describe('persistence with tables', () => {
  it('reads follows from its table and writes only the changed rows', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SECRET_KEY = 'x'
    const calls: [string, { method?: string; body?: string }][] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init: { method?: string; body?: string }) => {
        calls.push([url, init])
        if (url.includes('/kv?')) return Promise.resolve(ok([]))
        if (url.includes('/follows?select'))
          return Promise.resolve(ok([{ followed_wallet: 'A', id: 'U:A', position: 0, user_wallet: 'U' }]))
        return Promise.resolve(ok([]))
      }),
    )
    expect(await startPersistence()).toBe('supabase')
    expect(readJson('/d/follows.json')).toEqual({ U: ['A'] })

    calls.length = 0
    writeJson('/d/follows.json', { U: ['B'] })
    await flushPersistence()
    expect(calls.map(([url, init]) => `${init.method} ${url.split('/rest/v1/')[1]}`)).toEqual([
      'POST follows?on_conflict=id',
      `DELETE follows?id=in.(${encodeURIComponent('"U:A"')})`,
    ])
    expect(JSON.parse(calls[0]![1].body!)).toEqual([{ followed_wallet: 'B', id: 'U:B', position: 0, user_wallet: 'U' }])
  })

  it('keeps follows in kv when the tables do not exist yet', async () => {
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_SECRET_KEY = 'x'
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url.includes('/kv?') ? ok([{ data: { U: ['A'] }, name: 'follows' }]) : { ok: false, status: 404 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    await startPersistence()
    writeJson('/d/follows.json', { U: ['A', 'B'] })
    await flushPersistence()
    expect(fetchMock.mock.calls.at(-1)?.[0]).toBe('https://example.supabase.co/rest/v1/kv?on_conflict=name')
  })
})
