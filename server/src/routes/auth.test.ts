import { createSignInMessage } from '@solana/wallet-standard-util'
import { generateKeyPairSync, sign } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

// No chain lookups in tests: the wallet has no Genesis Token and no .skr name.
vi.mock('../services/seeker-identity', () => ({
  lookupSeekerIdentity: async () => ({ isGenesis: false, skrName: null }),
}))

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function base58(bytes: Uint8Array) {
  let num = 0n
  for (const b of bytes) num = num * 256n + BigInt(b)
  let out = ''
  while (num > 0n) {
    out = ALPHABET[Number(num % 58n)] + out
    num /= 58n
  }
  for (const b of bytes) {
    if (b !== 0) break
    out = '1' + out
  }
  return out
}

let app: import('hono').Hono

beforeAll(async () => {
  process.env.COINGECKO_API_KEY = 'test'
  process.env.JWT_SECRET = 'x'.repeat(32)
  process.env.USERS_FILE = join(tmpdir(), `pulse-users-${Date.now()}.json`)
  app = (await import('./auth')).auth
})

function wallet() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  return { address: base58(new Uint8Array(raw)), privateKey }
}

async function signIn(w: ReturnType<typeof wallet>, tamper = false) {
  const issued = (await (await app.request('/auth/siws/nonce', { method: 'POST' })).json()) as Record<string, string>
  const message = createSignInMessage({ ...issued, address: w.address } as never)
  const signature = sign(null, tamper ? new Uint8Array([...message, 1]) : message, w.privateKey)
  return {
    issued,
    response: await app.request('/auth/siws/verify', {
      body: JSON.stringify({
        address: w.address,
        nonce: issued.nonce,
        signature: Array.from(signature),
        signedMessage: Array.from(message),
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }),
  }
}

describe('SIWS auth', () => {
  it('issues a payload, accepts a valid signature, and marks the wallet new once', async () => {
    const w = wallet()
    const first = await signIn(w)
    expect(first.response.status).toBe(200)
    const body = (await first.response.json()) as { isNew: boolean; token: string; user: { wallet: string } }
    expect(body.isNew).toBe(true)
    expect(body.user.wallet).toBe(w.address)

    // Signing out and in again: same wallet is an existing user, not new.
    const second = await signIn(w)
    expect(second.response.status).toBe(200)
    expect(((await second.response.json()) as { isNew: boolean }).isNew).toBe(false)

    const me = await app.request('/me', { headers: { authorization: `Bearer ${body.token}` } })
    expect(me.status).toBe(200)
  })

  it('rejects a tampered message', async () => {
    const { response } = await signIn(wallet(), true)
    expect(response.status).toBe(401)
  })

  it('does not accept the same nonce twice', async () => {
    const w = wallet()
    const issued = (await (await app.request('/auth/siws/nonce', { method: 'POST' })).json()) as Record<string, string>
    const message = createSignInMessage({ ...issued, address: w.address } as never)
    const body = JSON.stringify({
      address: w.address,
      nonce: issued.nonce,
      signature: Array.from(sign(null, message, w.privateKey)),
      signedMessage: Array.from(message),
    })
    const init = { body, headers: { 'content-type': 'application/json' }, method: 'POST' }
    expect((await app.request('/auth/siws/verify', init)).status).toBe(200)
    expect((await app.request('/auth/siws/verify', init)).status).toBe(401)
  })

  it('refuses /me without a valid token', async () => {
    expect((await app.request('/me')).status).toBe(401)
    expect((await app.request('/me', { headers: { authorization: 'Bearer nope' } })).status).toBe(401)
  })
})
