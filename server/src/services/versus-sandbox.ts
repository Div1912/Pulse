/**
 * Versus Sandbox transport (demo only). Talks to the local Rust harness that runs the real Phoenix programs and the
 * Spread Guard in an isolated LiteSVM. It has no mainnet broadcaster, never touches the global RPC and never receives
 * a wallet token or live transaction bytes. When the harness is down it fails closed: no fallback to Practice or
 * mainnet.
 */

export interface SandboxConfig {
  url: string
  token: string
  timeoutMs: number
}

export class SandboxDown extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SandboxDown'
  }
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])

/**
 * Read and check the demo-only settings. Returns null when the Sandbox is off (the production default). Throws at
 * start-up when it is on but unsafe, so a misconfigured demo server never starts half-working.
 */
export function sandboxConfig(env: Record<string, string | undefined> = process.env): SandboxConfig | null {
  if (env.VERSUS_SANDBOX_ENABLED?.trim() !== 'true') return null
  if (env.VERSUS_LIVE_ENABLED?.trim() === 'true') {
    throw new Error('VERSUS_LIVE_ENABLED=true is not allowed while the Versus Sandbox is enabled')
  }
  const raw = env.VERSUS_SANDBOX_URL?.trim() || 'http://127.0.0.1:8788'
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('VERSUS_SANDBOX_URL is not a valid URL')
  }
  if (url.protocol !== 'http:' || !LOOPBACK.has(url.hostname)) {
    throw new Error('VERSUS_SANDBOX_URL must be a loopback http address (the harness never leaves this machine)')
  }
  const token = env.VERSUS_SANDBOX_TOKEN?.trim() ?? ''
  if (token.length < 24) throw new Error('VERSUS_SANDBOX_TOKEN must be at least 24 characters')
  const timeoutMs = Number(env.VERSUS_SANDBOX_TIMEOUT_MS ?? 10_000)
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1000 || timeoutMs > 60_000) {
    throw new Error('VERSUS_SANDBOX_TIMEOUT_MS must be between 1000 and 60000')
  }
  return { timeoutMs, token, url: url.origin }
}

export interface HarnessReply {
  status: number
  body: unknown
}

/** One call to the harness. `owner` binds the session; the service token never leaves this process. */
export async function harnessCall(
  config: SandboxConfig,
  method: 'GET' | 'POST',
  path: string,
  owner: string | null,
  body?: unknown,
  fetchImpl: typeof fetch = fetch,
): Promise<HarnessReply> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.timeoutMs)
  try {
    const res = await fetchImpl(`${config.url}${path}`, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: {
        authorization: `Bearer ${config.token}`,
        'content-type': 'application/json',
        ...(owner ? { 'x-versus-owner': owner } : {}),
      },
      method,
      signal: controller.signal,
    })
    const json = (await res.json().catch(() => null)) as unknown
    return { body: json, status: res.status }
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError'
    throw new SandboxDown(aborted ? 'The local Sandbox did not answer in time.' : 'The local Sandbox is not running.')
  } finally {
    clearTimeout(timer)
  }
}

/** Session ids are minted by the harness: `vs_` + 20 hex characters. */
export const SESSION_ID = /^vs_[0-9a-f]{20}$/
export const QUOTE_ID = /^q_[0-9a-f]{20}$/
export const SCENARIOS = ['success', 'low_depth', 'guard_bound', 'move_prices'] as const
export const SANDBOX_SYMBOLS = ['SOL', 'ETH', 'BTC'] as const

/** A signed-in wallet owns its session; a signed-out demo device owns one by its local id. */
export function ownerFor(wallet: string | null, deviceId: string | undefined): string | null {
  if (wallet && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) return `w_${wallet}`
  const id = deviceId?.trim().toLowerCase() ?? ''
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return `d_${id.replace(/-/g, '')}`
  return null
}
