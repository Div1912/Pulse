import { describe, expect, it, vi } from 'vitest'

import { verifySupabaseToken } from '../services/google-auth'

vi.mock('../services/google-auth', async (orig) => ({
  ...(await orig<typeof import('../services/google-auth')>()),
  verifySupabaseToken: vi.fn(async (t: string) =>
    t === 'g1'
      ? { email: 'a@b.co', sub: 'sub-1' }
      : t === 'g2'
        ? { email: null, sub: 'sub-2' }
        : t === 'g3'
          ? { email: null, sub: 'sub-3' }
          : null,
  ),
}))
vi.mock('./auth', () => ({
  walletFromRequest: async (h?: string) => (h === 'Bearer w1' ? 'W1' : h === 'Bearer w2' ? 'W2' : null),
}))
const links = new Map<string, string>()
const backups = new Map<string, { address: string; blob: string }>()
vi.mock('../services/google-link-store', () => ({
  linkedGoogle: (w: string) => [...links].find(([, a]) => a === w)?.[0] ?? null,
  linkedWallet: (s: string) => links.get(s) ?? null,
  linkWallet: (s: string, w: string) => links.set(s, w),
  validateGoogleWalletBinding: (sub: string, wallet: string) => {
    const bound = backups.get(sub)?.address ?? links.get(sub) ?? null
    if (bound && bound !== wallet) {
      return { code: 'account_has_wallet' as const, message: 'already bound', ok: false as const }
    }
    const owner =
      [...links].find(([, a]) => a === wallet)?.[0] ?? [...backups].find(([, b]) => b.address === wallet)?.[0] ?? null
    if (owner && owner !== sub) {
      return { code: 'wallet_has_account' as const, message: 'belongs to another', ok: false as const }
    }
    return { ok: true as const }
  },
}))
vi.mock('../services/wallet-backup-store', () => ({
  backupOf: (s: string) => backups.get(s) ?? null,
  backupOwnerOf: (w: string) => [...backups].find(([, b]) => b.address === w)?.[0] ?? null,
  saveBackup: (s: string, b: { address: string; blob: string }) => backups.set(s, b),
}))
vi.mock('../services/user-store', () => ({
  findUser: (w: string) => (w === 'W1' ? { handle: 'raj', wallet: 'W1' } : null),
  upsertUser: (w: string) => ({ isNew: false, user: { wallet: w } }),
}))

const { googleAuth } = await import('./google-auth')
const ADDR_A = '11111111111111111111111111111112'
const ADDR_B = 'So11111111111111111111111111111111111111112'
const blob = JSON.stringify({ ct: 'c', nonce: 'n', salt: 's', v: 1 })
const call = (method: string, path: string, body: unknown, authorization?: string) =>
  googleAuth.request(path, {
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
    method,
  })

describe('google auth routes', () => {
  it('rejects tokens that do not verify', async () => {
    expect((await call('POST', '/auth/google/session', { accessToken: 'bad' })).status).toBe(401)
    expect((await call('POST', '/wallet-backup/fetch', {})).status).toBe(401)
    expect(verifySupabaseToken).toHaveBeenCalled()
  })

  it('saves, reports and returns a backup, and guards against replacing it with another wallet', async () => {
    expect((await (await call('POST', '/auth/google/session', { accessToken: 'g1' })).json()).hasBackup).toBe(false)
    expect((await call('PUT', '/wallet-backup', { accessToken: 'g1', address: 'nope', blob })).status).toBe(400)
    expect((await call('PUT', '/wallet-backup', { accessToken: 'g1', address: ADDR_A, blob: '{}' })).status).toBe(400)
    expect((await call('PUT', '/wallet-backup', { accessToken: 'g1', address: ADDR_A, blob })).status).toBe(200)
    expect(await (await call('POST', '/auth/google/session', { accessToken: 'g1' })).json()).toMatchObject({
      address: ADDR_A,
      hasBackup: true,
    })
    expect(await (await call('POST', '/wallet-backup/fetch', { accessToken: 'g1' })).json()).toEqual({
      address: ADDR_A,
      blob,
    })
    expect((await call('PUT', '/wallet-backup', { accessToken: 'g1', address: ADDR_B, blob })).status).toBe(409)
    expect(
      (await call('PUT', '/wallet-backup', { accessToken: 'g1', address: ADDR_B, blob, replace: true })).status,
    ).toBe(409)
    // Another Google account cannot back up ADDR_A either; same account can re-encrypt ADDR_A.
    expect((await call('PUT', '/wallet-backup', { accessToken: 'g2', address: ADDR_A, blob })).status).toBe(409)
    expect((await call('PUT', '/wallet-backup', { accessToken: 'g1', address: ADDR_A, blob })).status).toBe(200)
  })

  it('does not show one account another account’s backup', async () => {
    expect((await call('POST', '/wallet-backup/fetch', { accessToken: 'g2' })).status).toBe(404)
  })

  it('links a wallet to a Google account and remembers it', async () => {
    expect((await call('PUT', '/auth/google/link', { accessToken: 'g3' })).status).toBe(401)
    expect((await call('PUT', '/auth/google/link', { accessToken: 'bad' }, 'Bearer w1')).status).toBe(401)
    expect((await call('PUT', '/auth/google/link', { accessToken: 'g3' }, 'Bearer w1')).status).toBe(200)
    expect(await (await call('POST', '/auth/google/session', { accessToken: 'g3' })).json()).toMatchObject({
      address: 'W1',
      handle: 'raj',
      hasAccount: true,
      hasBackup: false,
    })
    expect((await call('PUT', '/auth/google/link', { accessToken: 'g3' }, 'Bearer w2')).status).toBe(409)
    expect((await call('PUT', '/auth/google/link', { accessToken: 'g1' }, 'Bearer w1')).status).toBe(409)
  })
})
