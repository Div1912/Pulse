import { env } from '../../env'
import type { GlobalEvent, GlobalFilter } from '../../api-types'
import { normaliseEvent, normaliseEvents } from '../../rules/global-predict'

const BASE = 'https://api.jup.ag/prediction/v1'

export class PredictionError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

async function call(path: string, init?: RequestInit): Promise<unknown> {
  if (!env.jupiterKey)
    throw new PredictionError(503, 'not_set_up', 'Prediction markets are not set up on the server yet.')
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { accept: 'application/json', 'content-type': 'application/json', 'x-api-key': env.jupiterKey },
    signal: AbortSignal.timeout(15_000),
  })
  const body = (await response.json().catch(() => null)) as {
    code?: unknown
    error?: unknown
    message?: unknown
  } | null
  if (!response.ok || body === null) {
    const code = typeof body?.code === 'string' ? body.code : typeof body?.error === 'string' ? body.error : 'upstream'
    if (code === 'unsupported_region') {
      throw new PredictionError(451, code, 'Prediction trading is not available in your region.')
    }
    console.error('jupiter prediction', response.status, path, JSON.stringify(body)?.slice(0, 300))
    throw new PredictionError(response.status, code, 'Prediction markets are not reachable right now.')
  }
  return body
}

/** Small cache with in-flight sharing, so a busy hub makes one upstream call per key and window. */
const cache = new Map<string, { at: number; value: Promise<unknown> }>()
function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>
  const value = load()
  cache.set(key, { at: Date.now(), value })
  value.catch(() => cache.delete(key))
  return value
}

export function listGlobalEvents(input: { category?: string; filter?: GlobalFilter; limit?: number }) {
  const query = new URLSearchParams({ includeMarkets: 'true' })
  if (input.category) query.set('category', input.category)
  if (input.filter) query.set('filter', input.filter)
  query.set('limit', String(input.limit ?? 40))
  const key = `events?${query.toString()}`
  return cached(key, 30_000, async () => normaliseEvents(await call(`/events?${query.toString()}`)))
}

export function searchGlobalEvents(text: string) {
  const query = new URLSearchParams({ includeMarkets: 'true', limit: '20', query: text })
  return cached(`search?${query.toString()}`, 30_000, async () =>
    normaliseEvents(await call(`/events/search?${query.toString()}`)),
  )
}

export function getGlobalEvent(id: string): Promise<GlobalEvent | null> {
  return cached(`event:${id}`, 10_000, async () => {
    const body = (await call(`/events/${encodeURIComponent(id)}?includeMarkets=true`)) as { data?: unknown } | null
    return normaliseEvent(body && typeof body === 'object' && 'data' in body ? body.data : body)
  })
}
