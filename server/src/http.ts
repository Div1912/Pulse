import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

/** Error body the app understands: { error: { code, message } }. Messages are plain words for the user. */
export function fail(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  return c.json({ error: { code, message } }, status)
}

export const upstreamDown = (c: Context) =>
  fail(c, 502, 'upstream_unavailable', 'Market data is not reachable right now. Please try again in a moment.')
