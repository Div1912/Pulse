import { Hono, type Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

import { fail } from '../http'
import {
  harnessCall,
  ownerFor,
  QUOTE_ID,
  SANDBOX_SYMBOLS,
  SandboxDown,
  SCENARIOS,
  SESSION_ID,
  type SandboxConfig,
} from '../services/versus-sandbox'
import { walletFromRequest } from './auth'

const DOWN =
  'The local Versus Sandbox is not running. Nothing was sent anywhere, and Pulse did not switch to live or Practice.'

/**
 * Demo-only Versus Sandbox routes. Mounted only when VERSUS_SANDBOX_ENABLED=true (never on the production server).
 * Every request is explicit about environment=sandbox; every session is bound to its owner inside the harness.
 */
export function versusSandbox(config: SandboxConfig, fetchImpl: typeof fetch = fetch) {
  const routes = new Hono()

  async function owner(c: Context) {
    const wallet = await walletFromRequest(c.req.header('authorization'))
    return ownerFor(wallet, c.req.header('x-versus-device'))
  }

  async function relay(c: Context, method: 'GET' | 'POST', path: string, body?: unknown, needsOwner = true) {
    const who = needsOwner ? await owner(c) : null
    if (needsOwner && !who) return fail(c, 401, 'unauthorized', 'Open the Sandbox from the Pulse app to get a session.')
    try {
      const reply = await harnessCall(config, method, path, who, body, fetchImpl)
      if (reply.status >= 500) {
        const message = (reply.body as { error?: { message?: string } } | null)?.error?.message
        return fail(c, 502, 'sandbox_error', message ?? 'The Sandbox hit an error. Reset the session and try again.')
      }
      return c.json(reply.body as object, reply.status as ContentfulStatusCode)
    } catch (error) {
      if (error instanceof SandboxDown) return fail(c, 503, 'sandbox_unavailable', DOWN)
      throw error
    }
  }

  const sessionPath = (c: Context) => {
    const id = c.req.param('id') ?? ''
    return SESSION_ID.test(id) ? `/sessions/${id}` : null
  }

  async function body(c: Context): Promise<Record<string, unknown> | null> {
    const b = (await c.req.json().catch(() => null)) as unknown
    return b && typeof b === 'object' && !Array.isArray(b) ? (b as Record<string, unknown>) : null
  }

  routes.get('/versus/sandbox/health', (c) => relay(c, 'GET', '/health', undefined, false))

  routes.post('/versus/sandbox/sessions', (c) => relay(c, 'POST', '/sessions', {}))

  routes.get('/versus/sandbox/sessions/:id', (c) => {
    const path = sessionPath(c)
    return path ? relay(c, 'GET', path) : fail(c, 400, 'bad_session', 'That is not a Sandbox session.')
  })

  routes.get('/versus/sandbox/sessions/:id/evidence', (c) => {
    const path = sessionPath(c)
    return path ? relay(c, 'GET', `${path}/evidence`) : fail(c, 400, 'bad_session', 'That is not a Sandbox session.')
  })

  routes.post('/versus/sandbox/sessions/:id/preview', async (c) => {
    const path = sessionPath(c)
    if (!path) return fail(c, 400, 'bad_session', 'That is not a Sandbox session.')
    const b = await body(c)
    if (b?.environment !== 'sandbox')
      return fail(c, 400, 'bad_environment', 'This request must say environment=sandbox.')
    const symbols: readonly string[] = SANDBOX_SYMBOLS
    if (b.operation === 'close') return relay(c, 'POST', `${path}/preview`, { operation: 'close' })
    if (b.operation !== 'open') return fail(c, 400, 'bad_request', 'Choose open or close.')
    if (
      typeof b.long !== 'string' ||
      typeof b.short !== 'string' ||
      !symbols.includes(b.long) ||
      !symbols.includes(b.short)
    ) {
      return fail(c, 400, 'bad_market', 'Pick two of SOL, ETH and BTC.')
    }
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
    const marginUsd = n(b.marginUsd)
    const leverage = n(b.leverage)
    if (marginUsd === null || leverage === null) return fail(c, 400, 'bad_request', 'Enter a margin and a leverage.')
    return relay(c, 'POST', `${path}/preview`, {
      leverage,
      long: b.long,
      marginUsd,
      operation: 'open',
      short: b.short,
      slippageBps: n(b.slippageBps) ?? 50,
    })
  })

  for (const kind of ['open', 'close'] as const) {
    routes.post(`/versus/sandbox/sessions/:id/${kind}`, async (c) => {
      const path = sessionPath(c)
      if (!path) return fail(c, 400, 'bad_session', 'That is not a Sandbox session.')
      const b = await body(c)
      if (b?.environment !== 'sandbox')
        return fail(c, 400, 'bad_environment', 'This request must say environment=sandbox.')
      if (typeof b.quoteId !== 'string' || !QUOTE_ID.test(b.quoteId)) return fail(c, 400, 'bad_quote', 'Preview first.')
      if (typeof b.idempotencyKey !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(b.idempotencyKey)) {
        return fail(c, 400, 'bad_request', 'Missing request id.')
      }
      return relay(c, 'POST', `${path}/${kind}`, { idempotencyKey: b.idempotencyKey, quoteId: b.quoteId })
    })
  }

  routes.post('/versus/sandbox/sessions/:id/scenario', async (c) => {
    const path = sessionPath(c)
    if (!path) return fail(c, 400, 'bad_session', 'That is not a Sandbox session.')
    const b = await body(c)
    const scenarios: readonly string[] = SCENARIOS
    if (typeof b?.id !== 'string' || !scenarios.includes(b.id)) {
      return fail(c, 400, 'bad_scenario', 'That scenario is not on the Sandbox list.')
    }
    return relay(c, 'POST', `${path}/scenario`, { id: b.id })
  })

  routes.post('/versus/sandbox/sessions/:id/reset', (c) => {
    const path = sessionPath(c)
    return path ? relay(c, 'POST', `${path}/reset`, {}) : fail(c, 400, 'bad_session', 'That is not a Sandbox session.')
  })

  return routes
}
