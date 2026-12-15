// Versus API client: supports both Live Mainnet (/versus/live/* via Pulse backend / Railway) and optional local
// Sandbox (/versus/sandbox/* via the demo laptop harness).

import { api, API_URL } from '@/shared/api/client'
import type {
  VersusChartResponse,
  VersusEvidence,
  VersusLiveMarketsResponse,
  VersusLiveQuote,
  VersusLiveReceipt,
  VersusLiveStateResponse,
  VersusLiveTxResponse,
  VersusQuote,
  VersusRange,
  VersusReceipt,
  VersusSession,
  VersusSymbol,
} from '@/shared/api/types'
import { kv } from '@/shared/storage'

export const VERSUS_SANDBOX_API = process.env.EXPO_PUBLIC_VERSUS_SANDBOX_API_URL?.replace(/\/$/, '') ?? ''
export const versusSandboxEnabled =
  process.env.EXPO_PUBLIC_VERSUS_SANDBOX_ENABLED === 'true' && VERSUS_SANDBOX_API.length > 0

export class VersusError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'VersusError'
  }
}

const DEVICE_KEY = 'versus.device-id'

/** Random local id that owns this device's Sandbox session when the demo server cannot verify a sign-in. */
function deviceId(): string {
  const saved = kv.getString(DEVICE_KEY)
  if (saved) return saved
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  b[6] = (b[6]! & 0x0f) | 0x40
  b[8] = (b[8]! & 0x3f) | 0x80
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
  kv.set(DEVICE_KEY, id)
  return id
}

export function requestKey(): string {
  const b = new Uint8Array(12)
  crypto.getRandomValues(b)
  return `vs-${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`
}

async function callBase<T>(
  baseUrl: string,
  path: string,
  token: string | null,
  body?: unknown,
  timeoutMs = 20_000,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${baseUrl}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...extraHeaders,
      },
      method: body === undefined ? 'GET' : 'POST',
      signal: controller.signal,
    })
    const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | T | null
    if (!res.ok) {
      const e = (json as { error?: { code?: string; message?: string } } | null)?.error
      throw new VersusError(e?.code ?? 'error', e?.message ?? 'Request failed.', res.status)
    }
    return json as T
  } catch (error) {
    if (error instanceof VersusError) throw error
    throw new VersusError('network', 'Could not reach the Versus server. Check your connection and try again.', 0)
  } finally {
    clearTimeout(timer)
  }
}

async function callSandbox<T>(path: string, token: string | null, body?: unknown, timeoutMs = 20_000): Promise<T> {
  if (!versusSandboxEnabled) throw new VersusError('disabled', 'The Versus Sandbox is not part of this build.', 0)
  try {
    return await callBase<T>(VERSUS_SANDBOX_API, path, token, body, timeoutMs, { 'x-versus-device': deviceId() })
  } catch (error) {
    if (error instanceof VersusError && error.code === 'network') {
      throw new VersusError(
        'sandbox_unreachable',
        'Cannot reach the Sandbox demo server. Check that it is running on the laptop and that USB reverse is on.',
        0,
      )
    }
    throw error
  }
}

/**
 * Live Mainnet calls go to the Pulse backend (`EXPO_PUBLIC_API_URL`, e.g. Railway). In local dev builds where
 * `EXPO_PUBLIC_VERSUS_SANDBOX_API_URL` is configured, try that local server first so new live routes can be tested
 * locally before deploying to Railway, falling back to Railway transparently if local is off.
 */
async function callLive<T>(path: string, token: string | null, body?: unknown, timeoutMs = 25_000): Promise<T> {
  if (versusSandboxEnabled) {
    try {
      return await callBase<T>(VERSUS_SANDBOX_API, path, token, body, timeoutMs)
    } catch (error) {
      if (error instanceof VersusError && error.status >= 400 && error.status !== 404) throw error
      if (!API_URL) throw error
    }
  }
  return api<T>(path, {
    body,
    method: body === undefined ? 'GET' : 'POST',
    timeoutMs,
    token,
  })
}

const sbBase = '/versus/sandbox'
const sbSession = (id: string) => `${sbBase}/sessions/${id}`

export const versusApi = {
  close: (token: string | null, id: string, quoteId: string, idempotencyKey: string) =>
    callSandbox<{ receipt: VersusReceipt; replayed: boolean }>(
      `${sbSession(id)}/close`,
      token,
      { environment: 'sandbox', idempotencyKey, quoteId },
      45_000,
    ),
  evidence: (token: string | null, id: string) => callSandbox<VersusEvidence>(`${sbSession(id)}/evidence`, token),
  open: (token: string | null, id: string, quoteId: string, idempotencyKey: string) =>
    callSandbox<{ receipt: VersusReceipt; replayed: boolean }>(
      `${sbSession(id)}/open`,
      token,
      { environment: 'sandbox', idempotencyKey, quoteId },
      45_000,
    ),
  previewClose: (token: string | null, id: string) =>
    callSandbox<{ quote: VersusQuote }>(`${sbSession(id)}/preview`, token, {
      environment: 'sandbox',
      operation: 'close',
    }),
  previewOpen: (
    token: string | null,
    id: string,
    req: { long: VersusSymbol; short: VersusSymbol; marginUsd: number; leverage: number },
  ) =>
    callSandbox<{ quote: VersusQuote }>(`${sbSession(id)}/preview`, token, {
      environment: 'sandbox',
      operation: 'open',
      ...req,
    }),
  reset: (token: string | null, id: string) => callSandbox<VersusSession>(`${sbSession(id)}/reset`, token, {}),
  scenario: (token: string | null, id: string, scenario: string) =>
    callSandbox<VersusSession>(`${sbSession(id)}/scenario`, token, { id: scenario }),
  session: (token: string | null) => callSandbox<VersusSession>(`${sbBase}/sessions`, token, {}, 60_000),
  state: (token: string | null, id: string) => callSandbox<VersusSession>(sbSession(id), token),
}

export const versusLiveApi = {
  build: (token: string, quoteId: string) =>
    callLive<VersusLiveTxResponse>('/versus/live/build', token, { quoteId }, 30_000),
  chart: (long: string, short: string, range: VersusRange) =>
    callLive<VersusChartResponse>(
      `/versus/live/chart?long=${encodeURIComponent(long)}&short=${encodeURIComponent(short)}&range=${range}`,
      null,
    ),
  markets: () => callLive<VersusLiveMarketsResponse>('/versus/live/markets', null),
  previewClose: (token: string, slippageBps = 50, tightBoundTest = false) =>
    callLive<{ quote: VersusLiveQuote }>('/versus/live/preview', token, {
      operation: 'close',
      slippageBps,
      tightBoundTest,
    }),
  previewOpen: (
    token: string,
    req: {
      long: string
      short: string
      totalMarginUsd: number
      leverage: number
      slippageBps?: number
      tightBoundTest?: boolean
    },
  ) => callLive<{ quote: VersusLiveQuote }>('/versus/live/preview', token, { operation: 'open', ...req }),
  setup: (token: string) => callLive<{ requestId: string; transaction: string }>('/versus/live/setup', token, {}),
  setupSubmit: (token: string, signedTransaction: string) =>
    callLive<{ signature: string; solscanUrl: string; status: string }>(
      '/versus/live/setup/submit',
      token,
      { signedTransaction },
      45_000,
    ),
  state: (token: string) => callLive<VersusLiveStateResponse>('/versus/live/state', token),
  submit: (token: string, requestId: string, signedTransaction: string) =>
    callLive<{ receipt: VersusLiveReceipt }>('/versus/live/submit', token, { requestId, signedTransaction }, 45_000),
}
