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

    writeJson('/any/where/alerts.json', { alerts: [] })
    await flushPersistence()
    const [url, init] = fetchMock.mock.calls[1] as [string, { body: string; headers: Record<string, string> }]
    expect(url).toBe('https://example.supabase.co/rest/v1/kv?on_conflict=name')
    expect(init.headers.apikey).toBe('sb_secret_test')
    expect(JSON.parse(init.body)[0]).toMatchObject({ data: { alerts: [] }, name: 'alerts' })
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
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce({ ok: false, status: 500 })
      .mockResolvedValue(ok())
    vi.stubGlobal('fetch', fetchMock)
    await startPersistence()
    writeJson('/x/trades.json', [1])
    await flushPersistence()
    await flushPersistence()
    expect(fetchMock).toHaveBeenCalledTimes(3) // load, failed write, retried write
  })
})
