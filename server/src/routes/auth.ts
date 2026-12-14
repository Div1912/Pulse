import type { SolanaSignInInput, SolanaSignInOutput } from '@solana/wallet-standard-features'
import { parseSignInMessageText, verifySignIn } from '@solana/wallet-standard-util'
import { Hono } from 'hono'
import { jwtVerify, SignJWT } from 'jose'
import { randomBytes } from 'node:crypto'

import { env } from '../env'
import { fail } from '../http'
import * as persist from '../persist'
import { decodeBase58 } from '../services/base58'
import { verifySupabaseToken } from '../services/google-auth'
import { linkedGoogle, linkWallet, validateGoogleWalletBinding } from '../services/google-link-store'
import { lookupSeekerIdentity } from '../services/seeker-identity'
import { findUser, setSeekerIdentity, upsertUser, updateUser } from '../services/user-store'
import { backupOwnerOf } from '../services/wallet-backup-store'

const NONCE_TTL_MS = 5 * 60 * 1000
const SESSION_DAYS = 30
const secret = new TextEncoder().encode(env.jwtSecret)

/** Issued payloads waiting to be signed. Single use, five minutes. */
const pending = new Map<string, { expiresAt: number; payload: SolanaSignInInput }>()

function sweep() {
  const now = Date.now()
  for (const [nonce, entry] of pending) if (entry.expiresAt < now) pending.delete(nonce)
}

/** Why a sign-in failed, for the server log: which message fields differ from what was issued, and the raw text. */
export function explainRejection(input: SolanaSignInInput, address: string, output: SolanaSignInOutput): string {
  const text = new TextDecoder().decode(output.signedMessage)
  const parsed = parseSignInMessageText(text)
  if (!parsed) return `message did not parse as a sign-in message. text=${JSON.stringify(text.slice(0, 400))}`
  const got: Record<string, unknown> = { ...parsed }
  const expected: Record<string, unknown> = { ...input, address }
  const diffs = Object.keys(got)
    .concat(Object.keys(expected))
    .filter((k, i, all) => all.indexOf(k) === i)
    .filter((k) => JSON.stringify(got[k]) !== JSON.stringify(expected[k]))
    .map((k) => `${k}: issued=${JSON.stringify(expected[k])} signed=${JSON.stringify(got[k])}`)
  return diffs.length > 0
    ? `fields differ -> ${diffs.join(' | ')}`
    : 'fields match, so the signature bytes did not verify'
}

const isByteArray = (value: unknown, length?: number): value is number[] =>
  Array.isArray(value) &&
  (length === undefined || value.length === length) &&
  value.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)

async function issueToken(wallet: string) {
  return new SignJWT({ wal: wallet })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(wallet)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(secret)
}

/** Wallet address from a valid bearer token, or null. */
export async function walletFromRequest(header: string | undefined): Promise<string | null> {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] })
    return typeof payload.wal === 'string' ? payload.wal : null
  } catch {
    return null
  }
}

export const auth = new Hono()

auth.post('/auth/siws/nonce', (c) => {
  sweep()
  const now = Date.now()
  const nonce = randomBytes(16).toString('hex')
  const payload: SolanaSignInInput = {
    chainId: 'solana:mainnet',
    domain: env.siwsDomain,
    expirationTime: new Date(now + NONCE_TTL_MS).toISOString(),
    issuedAt: new Date(now).toISOString(),
    nonce,
    notBefore: new Date(now).toISOString(),
    requestId: randomBytes(8).toString('hex'),
    statement: 'Sign in to Pulse',
    uri: 'pulse://pulse',
    version: '1',
  }
  pending.set(nonce, { expiresAt: now + NONCE_TTL_MS, payload })
  return c.json(payload)
})

auth.post('/auth/siws/verify', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    address?: unknown
    googleToken?: unknown
    nonce?: unknown
    signature?: unknown
    signedMessage?: unknown
  } | null

  if (
    typeof body?.address !== 'string' ||
    typeof body.nonce !== 'string' ||
    !isByteArray(body.signature, 64) ||
    !isByteArray(body.signedMessage)
  ) {
    return fail(c, 400, 'bad_request', 'The sign-in details were incomplete. Please try again.')
  }

  const hasGoogle = typeof body.googleToken === 'string' && body.googleToken.length > 0
  let googleSub: string | null = null
  if (hasGoogle) {
    const verified = await verifySupabaseToken(body.googleToken as string)
    if (!verified) {
      return fail(c, 401, 'google_unverified', 'Google sign-in expired. Please sign in with Google again.')
    }
    googleSub = verified.sub
  } else {
    const owner = linkedGoogle(body.address) ?? backupOwnerOf(body.address)
    if (owner) {
      return fail(c, 401, 'google_required', 'Sign in with Google first to use this bound wallet.')
    }
  }

  const entry = pending.get(body.nonce)
  const publicKey = decodeBase58(body.address)
  if (!entry || entry.expiresAt < Date.now() || publicKey?.length !== 32) {
    return fail(c, 401, 'sign_in_expired', 'That sign-in request expired. Please tap Sign in again.')
  }
  // One use only, whatever happens next.
  pending.delete(body.nonce)

  const output: SolanaSignInOutput = {
    account: { address: body.address, chains: [], features: [], publicKey },
    signature: Uint8Array.from(body.signature),
    signedMessage: Uint8Array.from(body.signedMessage),
  }

  let valid = false
  try {
    valid = verifySignIn({ ...entry.payload, address: body.address }, output)
  } catch {
    valid = false
  }
  if (!valid) {
    console.error('sign-in rejected:', explainRejection(entry.payload, body.address, output))
    return fail(c, 401, 'bad_signature', 'Pulse could not verify that signature. Please try again.')
  }

  if (googleSub) {
    const check = validateGoogleWalletBinding(googleSub, body.address)
    if (!check.ok) return fail(c, 409, check.code, check.message)
    linkWallet(googleSub, body.address)
  }

  const { isNew } = upsertUser(body.address)
  // Seeker bonus: Genesis Token (2x Predict points, badge) and the .skr name, checked on chain at every sign-in.
  const user =
    setSeekerIdentity(body.address, await lookupSeekerIdentity(body.address)) ?? upsertUser(body.address).user
  const flushStoreNow = (persist as { flushStoreNow?: (store: string) => Promise<boolean> }).flushStoreNow
  if (flushStoreNow) {
    await flushStoreNow('users')
    if (googleSub) await flushStoreNow('google-links')
  } else {
    await (persist as { flushPersistence?: () => Promise<void> }).flushPersistence?.()
  }
  return c.json({ isNew, token: await issueToken(body.address), user })
})

auth.get('/me', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  const user = wallet ? findUser(wallet) : null
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  // Sessions last 30 days: refresh the Genesis Token and .skr name in the background so the next open shows them.
  void lookupSeekerIdentity(user.wallet).then((identity) => setSeekerIdentity(user.wallet, identity))
  return c.json({ user })
})

auth.patch('/me', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const body = (await c.req.json().catch(() => null)) as { currency?: unknown; lossLimitUsd?: unknown } | null
  const patch: { currency?: 'INR' | 'USD'; lossLimitUsd?: number | null } = {}
  if (body?.currency === 'INR' || body?.currency === 'USD') patch.currency = body.currency
  if (body?.lossLimitUsd === null || (typeof body?.lossLimitUsd === 'number' && body.lossLimitUsd >= 0)) {
    patch.lossLimitUsd = body.lossLimitUsd
  }
  const user = updateUser(wallet, patch)
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const flushStoreNow = (persist as { flushStoreNow?: (store: string) => Promise<boolean> }).flushStoreNow
  if (flushStoreNow) await flushStoreNow('users')
  return c.json({ user })
})
