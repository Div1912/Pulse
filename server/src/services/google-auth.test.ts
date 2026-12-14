import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'
import { describe, expect, it } from 'vitest'

import { googleStartUrl, verifySupabaseToken } from './google-auth'

const URL = 'https://proj.supabase.co'
const SECRET = 'a-shared-secret-of-at-least-32-chars!!'

async function hs(
  claims: Record<string, unknown>,
  opts: { aud?: string; iss?: string; exp?: string; secret?: string } = {},
) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(opts.iss ?? `${URL}/auth/v1`)
    .setAudience(opts.aud ?? 'authenticated')
    .setSubject('user-1')
    .setExpirationTime(opts.exp ?? '1h')
    .sign(new TextEncoder().encode(opts.secret ?? SECRET))
}
const google = { app_metadata: { provider: 'google', providers: ['google'] }, email: 'a@b.co' }

describe('verifySupabaseToken', () => {
  it('accepts a Google sign-in signed with the project secret', async () => {
    expect(await verifySupabaseToken(await hs(google), { secret: SECRET, url: URL })).toEqual({
      email: 'a@b.co',
      sub: 'user-1',
    })
  })

  it('rejects a wrong secret, issuer, audience, expiry and a non-Google provider', async () => {
    const d = { secret: SECRET, url: URL }
    expect(
      await verifySupabaseToken(await hs(google, { secret: 'another-secret-that-is-also-32-chars!!' }), d),
    ).toBeNull()
    expect(await verifySupabaseToken(await hs(google, { iss: 'https://evil.example/auth/v1' }), d)).toBeNull()
    expect(await verifySupabaseToken(await hs(google, { aud: 'anon' }), d)).toBeNull()
    expect(await verifySupabaseToken(await hs(google, { exp: '-1m' }), d)).toBeNull()
    expect(await verifySupabaseToken(await hs({ app_metadata: { provider: 'email' } }), d)).toBeNull()
    expect(await verifySupabaseToken('not.a.jwt', d)).toBeNull()
  })

  it('without the secret an HS256 token is refused', async () => {
    delete process.env.SUPABASE_JWT_SECRET
    expect(await verifySupabaseToken(await hs(google), { url: URL })).toBeNull()
  })

  it('accepts an asymmetric token from the project keys', async () => {
    const { privateKey, publicKey } = await generateKeyPair('ES256')
    const jwk = { ...(await exportJWK(publicKey)), alg: 'ES256', kid: 'k1' }
    const token = await new SignJWT({ ...google })
      .setProtectedHeader({ alg: 'ES256', kid: 'k1' })
      .setIssuer(`${URL}/auth/v1`)
      .setAudience('authenticated')
      .setSubject('user-2')
      .setExpirationTime('1h')
      .sign(privateKey)
    const keys = createLocalJWKSet({ keys: [jwk] })
    expect((await verifySupabaseToken(token, { keys, url: URL }))?.sub).toBe('user-2')
  })
})

describe('googleStartUrl', () => {
  it('points at the Supabase authorize page and returns to the app', () => {
    process.env.SUPABASE_URL = `${URL}/`
    expect(googleStartUrl()).toBe(
      `${URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent('pulse://auth-callback')}`,
    )
    delete process.env.SUPABASE_URL
    expect(googleStartUrl()).toBeNull()
  })
})
