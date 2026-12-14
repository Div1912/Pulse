import { Hono } from 'hono'

import { fail } from '../http'
import * as persist from '../persist'
import { googleStartUrl, verifySupabaseToken } from '../services/google-auth'
import { decodeBase58 } from '../services/base58'
import { linkedWallet, linkWallet, validateGoogleWalletBinding } from '../services/google-link-store'
import { findUser, upsertUser } from '../services/user-store'
import { backupOf, saveBackup } from '../services/wallet-backup-store'
import { walletFromRequest } from './auth'

export const googleAuth = new Hono()

const MAX_BLOB = 4096

/** The sealed backup the phone makes: {v:1, kdf:'scrypt', N, r, p, salt, nonce, ct}, all small and base64. */
function validBlob(blob: unknown): blob is string {
  if (typeof blob !== 'string' || blob.length === 0 || blob.length > MAX_BLOB) return false
  try {
    const o = JSON.parse(blob) as Record<string, unknown>
    return o.v === 1 && typeof o.salt === 'string' && typeof o.nonce === 'string' && typeof o.ct === 'string'
  } catch {
    return false
  }
}

async function identityOf(c: Parameters<typeof fail>[0], accessToken: unknown) {
  const id = typeof accessToken === 'string' ? await verifySupabaseToken(accessToken) : null
  return (
    id ?? fail(c, 401, 'google_unverified', 'Google sign-in could not be verified. Please sign in with Google again.')
  )
}

/** Start of "Continue with Google": the app opens this address in the browser. */
googleAuth.get('/auth/google/start', (c) => {
  const url = googleStartUrl()
  if (!url) return fail(c, 503, 'google_not_set_up', 'Google sign-in is not set up on this server yet.')
  return c.json({ url })
})

/** After Google: confirms the token and says whether a Pulse account / wallet backup already exists for this email. */
googleAuth.post('/auth/google/session', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { accessToken?: unknown } | null
  const id = await identityOf(c, body?.accessToken)
  if ('status' in id) return id
  const backup = backupOf(id.sub)
  const address = backup?.address ?? linkedWallet(id.sub)
  const user = address ? findUser(address) : null
  return c.json({
    address,
    email: id.email,
    handle: user?.handle ?? null,
    hasAccount: address !== null,
    hasBackup: backup !== null,
  })
})

googleAuth.post('/wallet-backup/fetch', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { accessToken?: unknown } | null
  const id = await identityOf(c, body?.accessToken)
  if ('status' in id) return id
  const backup = backupOf(id.sub)
  if (!backup) return fail(c, 404, 'no_backup', 'There is no wallet backup for this Google account.')
  return c.json({ address: backup.address, blob: backup.blob })
})

googleAuth.put('/wallet-backup', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    accessToken?: unknown
    address?: unknown
    blob?: unknown
  } | null
  const id = await identityOf(c, body?.accessToken)
  if ('status' in id) return id
  if (typeof body?.address !== 'string' || decodeBase58(body.address)?.length !== 32 || !validBlob(body.blob)) {
    return fail(c, 400, 'bad_backup', 'The wallet backup was not valid.')
  }
  const check = validateGoogleWalletBinding(id.sub, body.address)
  if (!check.ok) {
    return fail(c, 409, check.code === 'account_has_wallet' ? 'backup_exists' : check.code, check.message)
  }
  saveBackup(id.sub, { address: body.address, blob: body.blob })
  linkWallet(id.sub, body.address)
  upsertUser(body.address)
  const flushStoreNow = (persist as { flushStoreNow?: (store: string) => Promise<boolean> }).flushStoreNow
  if (flushStoreNow) {
    await Promise.all([flushStoreNow('wallet-backups'), flushStoreNow('google-links'), flushStoreNow('users')])
  } else {
    await (persist as { flushPersistence?: () => Promise<void> }).flushPersistence?.()
  }
  return c.json({ address: body.address, saved: true })
})

/** After a wallet signed in, ties it to the Google account the person signed up with. Strictly 1:1. */
googleAuth.put('/auth/google/link', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  const body = (await c.req.json().catch(() => null)) as { accessToken?: unknown } | null
  const id = await identityOf(c, body?.accessToken)
  if ('status' in id) return id
  const check = validateGoogleWalletBinding(id.sub, wallet)
  if (!check.ok) return fail(c, 409, check.code, check.message)
  linkWallet(id.sub, wallet)
  const flushStoreNow = (persist as { flushStoreNow?: (store: string) => Promise<boolean> }).flushStoreNow
  if (flushStoreNow) {
    await flushStoreNow('google-links')
  } else {
    await (persist as { flushPersistence?: () => Promise<void> }).flushPersistence?.()
  }
  return c.json({ linked: true })
})
