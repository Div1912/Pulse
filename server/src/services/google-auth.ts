import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** What a verified Supabase sign-in gives Pulse. The id is stable per Google account. */
export interface GoogleIdentity {
  email: string | null
  sub: string
}

/** Where the app sends the browser back to after Google. Supabase must list it under Redirect URLs. */
export const GOOGLE_REDIRECT = 'pulse://auth-callback'

const base = () => process.env.SUPABASE_URL?.replace(/\/$/, '') ?? null

/** The Supabase page that starts "Sign in with Google", or null when Supabase is not configured. */
export function googleStartUrl(): string | null {
  const url = base()
  if (!url) return null
  return `${url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(GOOGLE_REDIRECT)}`
}

let remoteKeys: { keys: JWTVerifyGetKey; url: string } | null = null
function jwks(url: string): JWTVerifyGetKey {
  if (remoteKeys?.url !== url) {
    remoteKeys = { keys: createRemoteJWKSet(new URL(`${url}/auth/v1/.well-known/jwks.json`)), url }
  }
  return remoteKeys.keys
}

/**
 * Checks a Supabase access token (signature, issuer, audience, expiry) and that it came from a Google sign-in.
 * New Supabase projects sign with asymmetric keys (read from the project's JWKS); older ones use a shared secret
 * (SUPABASE_JWT_SECRET). Nothing the app sends is trusted until this passes. `deps` is for tests.
 */
export async function verifySupabaseToken(
  token: string,
  deps: { keys?: JWTVerifyGetKey; secret?: string; url?: string } = {},
): Promise<GoogleIdentity | null> {
  const url = deps.url ?? base()
  if (!url || !token || token.length > 8192) return null
  try {
    const alg = decodeProtectedHeader(token).alg
    const options = { audience: 'authenticated', issuer: `${url}/auth/v1` }
    const verified =
      alg === 'HS256'
        ? await (async () => {
            const secret = deps.secret ?? process.env.SUPABASE_JWT_SECRET
            if (!secret) return null
            return jwtVerify(token, new TextEncoder().encode(secret), { ...options, algorithms: ['HS256'] })
          })()
        : await jwtVerify(token, deps.keys ?? jwks(url), { ...options, algorithms: ['ES256', 'RS256', 'EdDSA'] })
    if (!verified) return null
    const { payload } = verified
    const meta = payload.app_metadata as { provider?: unknown; providers?: unknown } | undefined
    const viaGoogle =
      meta?.provider === 'google' || (Array.isArray(meta?.providers) && meta.providers.includes('google'))
    if (!viaGoogle || typeof payload.sub !== 'string' || payload.sub.length === 0) return null
    return { email: typeof payload.email === 'string' ? payload.email : null, sub: payload.sub }
  } catch {
    return null
  }
}
