// Versus Sandbox client. Talks ONLY to the separate demo API base; it never uses the global API client, the global
// RPC or the wallet. Sandbox builds set both EXPO_PUBLIC_VERSUS_SANDBOX_* values; production builds leave them unset.

import type { VersusEvidence, VersusQuote, VersusReceipt, VersusSession, VersusSymbol } from '@/shared/api/types'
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

async function call<T>(path: string, token: string | null, body?: unknown, timeoutMs = 20_000): Promise<T> {
  if (!versusSandboxEnabled) throw new VersusError('disabled', 'The Versus Sandbox is not part of this build.', 0)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(`${VERSUS_SANDBOX_API}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json',
        'x-versus-device': deviceId(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      method: body === undefined ? 'GET' : 'POST',
      signal: controller.signal,
    })
    const json = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | T | null
    if (!res.ok) {
      const e = (json as { error?: { code?: string; message?: string } } | null)?.error
      throw new VersusError(e?.code ?? 'error', e?.message ?? 'The Sandbox did not accept that.', res.status)
    }
    return json as T
  } catch (error) {
    if (error instanceof VersusError) throw error
    throw new VersusError(
      'sandbox_unreachable',
      'Cannot reach the Sandbox demo server. Check that it is running on the laptop and that USB reverse is on.',
      0,
    )
  } finally {
    clearTimeout(timer)
  }
}

const base = '/versus/sandbox'
const s = (id: string) => `${base}/sessions/${id}`

export const versusApi = {
  close: (token: string | null, id: string, quoteId: string, idempotencyKey: string) =>
    call<{ receipt: VersusReceipt; replayed: boolean }>(
      `${s(id)}/close`,
      token,
      { environment: 'sandbox', idempotencyKey, quoteId },
      45_000,
    ),
  evidence: (token: string | null, id: string) => call<VersusEvidence>(`${s(id)}/evidence`, token),
  open: (token: string | null, id: string, quoteId: string, idempotencyKey: string) =>
    call<{ receipt: VersusReceipt; replayed: boolean }>(
      `${s(id)}/open`,
      token,
      { environment: 'sandbox', idempotencyKey, quoteId },
      45_000,
    ),
  previewClose: (token: string | null, id: string) =>
    call<{ quote: VersusQuote }>(`${s(id)}/preview`, token, { environment: 'sandbox', operation: 'close' }),
  previewOpen: (
    token: string | null,
    id: string,
    req: { long: VersusSymbol; short: VersusSymbol; marginUsd: number; leverage: number },
  ) => call<{ quote: VersusQuote }>(`${s(id)}/preview`, token, { environment: 'sandbox', operation: 'open', ...req }),
  reset: (token: string | null, id: string) => call<VersusSession>(`${s(id)}/reset`, token, {}),
  scenario: (token: string | null, id: string, scenario: string) =>
    call<VersusSession>(`${s(id)}/scenario`, token, { id: scenario }),
  session: (token: string | null) => call<VersusSession>(`${base}/sessions`, token, {}, 60_000),
  state: (token: string | null, id: string) => call<VersusSession>(s(id), token),
}
