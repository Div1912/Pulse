// Single fetch wrapper for the Pulse backend. The app never calls CoinGecko or Jupiter directly.

export const API_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? ''

/** False until the backend exists / is configured. Dev builds then fall back to a local session (see auth). */
export const isBackendConfigured = API_URL.length > 0

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly action?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function api<T>(
  path: string,
  options: {
    body?: unknown
    /** Extra headers, e.g. the user's own Jupiter session for TP/SL orders. */
    headers?: Record<string, string>
    method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
    timeoutMs?: number
    token?: string | null
  } = {},
): Promise<T> {
  if (!isBackendConfigured) {
    throw new ApiError('no-backend', 'The Pulse server is not set up yet.', 0)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000)

  try {
    const response = await fetch(`${API_URL}${path}`, {
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...options.headers,
      },
      method: options.method ?? 'GET',
      signal: controller.signal,
    })

    const json = (await response.json().catch(() => null)) as
      { error?: { action?: string; code?: string; message?: string } } | T | null

    if (!response.ok) {
      const error = (json as { error?: { action?: string; code?: string; message?: string } } | null)?.error
      throw new ApiError(
        error?.code ?? 'http-error',
        error?.message ?? 'Something went wrong. Please try again.',
        response.status,
        error?.action,
      )
    }

    return json as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('timeout', 'The server took too long to answer. Check your connection and try again.', 0)
    }
    throw new ApiError('network', 'Could not reach Pulse. Check your connection and try again.', 0)
  } finally {
    clearTimeout(timer)
  }
}
