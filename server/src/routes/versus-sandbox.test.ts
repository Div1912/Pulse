import { describe, expect, it, vi } from 'vitest'

const WALLET = 'W1111111111111111111111111111111111111111'
vi.mock('./auth', () => ({
  walletFromRequest: async (h: string | undefined) => (h === 'Bearer ok' ? WALLET : null),
}))

const { versusSandbox } = await import('./versus-sandbox')
const { ownerFor, sandboxConfig } = await import('../services/versus-sandbox')

const CONFIG = { timeoutMs: 2000, token: 'service-token-0123456789abcdef', url: 'http://127.0.0.1:8788' }
const SID = 'vs_0123456789abcdef0123'
const QID = 'q_0123456789abcdef0123'
const DEVICE = '0f8b8c1e-1d2a-4b3c-9d4e-5f6a7b8c9d0e'

type Call = { url: string; init: RequestInit }

function harness(reply: { status: number; body: unknown } | Error) {
  const calls: Call[] = []
  const impl = (async (url: string, init: RequestInit) => {
    calls.push({ init, url })
    if (reply instanceof Error) throw reply
    return new Response(JSON.stringify(reply.body), { status: reply.status })
  }) as unknown as typeof fetch
  return { calls, impl }
}

function nth(calls: Call[], i: number): Call {
  const call = calls[i]
  if (!call) throw new Error(`no harness call #${i}`)
  return call
}

const post = (body: unknown, headers: Record<string, string> = { authorization: 'Bearer ok' }) => ({
  body: JSON.stringify(body),
  headers: { 'content-type': 'application/json', ...headers },
  method: 'POST',
})

describe('sandboxConfig', () => {
  it('is off unless explicitly enabled (the production default)', () => {
    expect(sandboxConfig({})).toBeNull()
    expect(sandboxConfig({ VERSUS_SANDBOX_ENABLED: 'yes' })).toBeNull()
  })

  it('refuses unsafe settings at start-up', () => {
    const ok = { VERSUS_SANDBOX_ENABLED: 'true', VERSUS_SANDBOX_TOKEN: 'x'.repeat(24) }
    expect(sandboxConfig(ok)).toEqual({ timeoutMs: 10_000, token: 'x'.repeat(24), url: 'http://127.0.0.1:8788' })
    expect(() => sandboxConfig({ ...ok, VERSUS_LIVE_ENABLED: 'true' })).toThrow(/LIVE/)
    expect(() => sandboxConfig({ ...ok, VERSUS_SANDBOX_URL: 'https://example.com' })).toThrow(/loopback/)
    expect(() => sandboxConfig({ ...ok, VERSUS_SANDBOX_URL: 'http://10.0.0.5:8788' })).toThrow(/loopback/)
    expect(() => sandboxConfig({ ...ok, VERSUS_SANDBOX_TOKEN: 'short' })).toThrow(/24/)
    expect(() => sandboxConfig({ ...ok, VERSUS_SANDBOX_TIMEOUT_MS: '5' })).toThrow(/TIMEOUT/)
  })
})

describe('ownerFor', () => {
  it('prefers the signed-in wallet, else a device id, else nobody', () => {
    expect(ownerFor(WALLET, DEVICE)).toBe(`w_${WALLET}`)
    expect(ownerFor(null, DEVICE)).toBe('d_0f8b8c1e1d2a4b3c9d4e5f6a7b8c9d0e')
    expect(ownerFor(null, 'not-a-uuid')).toBeNull()
    expect(ownerFor('bad wallet', undefined)).toBeNull()
  })
})

describe('versus sandbox routes', () => {
  it('forwards the service token and the owner, never the user token', async () => {
    const h = harness({ body: { sessionId: SID }, status: 201 })
    const res = await versusSandbox(CONFIG, h.impl).request('/versus/sandbox/sessions', post({}))
    expect(res.status).toBe(201)
    const headers = nth(h.calls, 0).init.headers as Record<string, string>
    expect(headers.authorization).toBe(`Bearer ${CONFIG.token}`)
    expect(headers['x-versus-owner']).toBe(`w_${WALLET}`)
    expect(nth(h.calls, 0).url).toBe('http://127.0.0.1:8788/sessions')
  })

  it('accepts a demo device id when signed out', async () => {
    const h = harness({ body: { sessionId: SID }, status: 201 })
    const res = await versusSandbox(CONFIG, h.impl).request(
      '/versus/sandbox/sessions',
      post({}, { 'x-versus-device': DEVICE }),
    )
    expect(res.status).toBe(201)
    expect((nth(h.calls, 0).init.headers as Record<string, string>)['x-versus-owner']).toBe(
      'd_0f8b8c1e1d2a4b3c9d4e5f6a7b8c9d0e',
    )
  })

  it('needs an owner', async () => {
    const h = harness({ body: {}, status: 200 })
    expect((await versusSandbox(CONFIG, h.impl).request('/versus/sandbox/sessions', post({}, {}))).status).toBe(401)
    expect(h.calls).toHaveLength(0)
  })

  it('fails closed when the harness is down', async () => {
    const h = harness(new TypeError('fetch failed'))
    const res = await versusSandbox(CONFIG, h.impl).request('/versus/sandbox/sessions', post({}))
    expect(res.status).toBe(503)
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('sandbox_unavailable')
  })

  it('rejects bad session ids, scenarios and markets before calling the harness', async () => {
    const h = harness({ body: {}, status: 200 })
    const app = versusSandbox(CONFIG, h.impl)
    expect(
      (await app.request('/versus/sandbox/sessions/../../health', { headers: { authorization: 'Bearer ok' } })).status,
    ).toBe(404)
    expect(
      (await app.request('/versus/sandbox/sessions/vs_nothex', { headers: { authorization: 'Bearer ok' } })).status,
    ).toBe(400)
    expect((await app.request(`/versus/sandbox/sessions/${SID}/scenario`, post({ id: 'drain_all' }))).status).toBe(400)
    const preview = post({
      environment: 'sandbox',
      leverage: 2,
      long: 'DOGE',
      marginUsd: 50,
      operation: 'open',
      short: 'ETH',
    })
    expect((await app.request(`/versus/sandbox/sessions/${SID}/preview`, preview)).status).toBe(400)
    expect(h.calls).toHaveLength(0)
  })

  it('needs environment=sandbox on preview, open and close', async () => {
    const h = harness({ body: {}, status: 200 })
    const app = versusSandbox(CONFIG, h.impl)
    const open = post({ idempotencyKey: 'key-00000001', quoteId: QID })
    expect((await app.request(`/versus/sandbox/sessions/${SID}/open`, open)).status).toBe(400)
    const preview = post({ leverage: 2, long: 'SOL', marginUsd: 50, operation: 'open', short: 'ETH' })
    expect((await app.request(`/versus/sandbox/sessions/${SID}/preview`, preview)).status).toBe(400)
    expect(h.calls).toHaveLength(0)
  })

  it('forwards only allow-listed fields', async () => {
    const h = harness({ body: { quote: {} }, status: 200 })
    const app = versusSandbox(CONFIG, h.impl)
    const body = {
      environment: 'sandbox',
      extra: 'x',
      leverage: 2,
      long: 'SOL',
      marginUsd: 50,
      operation: 'open',
      short: 'ETH',
    }
    expect((await app.request(`/versus/sandbox/sessions/${SID}/preview`, post(body))).status).toBe(200)
    expect(JSON.parse(nth(h.calls, 0).init.body as string)).toEqual({
      leverage: 2,
      long: 'SOL',
      marginUsd: 50,
      operation: 'open',
      short: 'ETH',
      slippageBps: 50,
    })
    const exec = post({ environment: 'sandbox', idempotencyKey: 'key-00000001', quoteId: QID, wallet: 'x' })
    expect((await app.request(`/versus/sandbox/sessions/${SID}/close`, exec)).status).toBe(200)
    expect(nth(h.calls, 1).url).toBe(`http://127.0.0.1:8788/sessions/${SID}/close`)
    expect(JSON.parse(nth(h.calls, 1).init.body as string)).toEqual({ idempotencyKey: 'key-00000001', quoteId: QID })
  })

  it('passes harness refusals through and hides harness crashes', async () => {
    const stale = harness({ body: { error: { code: 'quote_stale', message: 'preview again' } }, status: 409 })
    const exec = post({ environment: 'sandbox', idempotencyKey: 'key-00000001', quoteId: QID })
    const res = await versusSandbox(CONFIG, stale.impl).request(`/versus/sandbox/sessions/${SID}/open`, exec)
    expect(res.status).toBe(409)
    const crash = harness({ body: { error: { code: 'internal', message: 'boom' } }, status: 500 })
    expect((await versusSandbox(CONFIG, crash.impl).request(`/versus/sandbox/sessions/${SID}/open`, exec)).status).toBe(
      502,
    )
  })
})
