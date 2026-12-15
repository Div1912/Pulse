import { Hono } from 'hono'

import type { HandleCheck, HandleLookup } from '../api-types'
import { fail } from '../http'
import * as persist from '../persist'
import { HANDLE_HOLD_MS, handleProblem, handleProblemText, normalizeHandle } from '../rules/handle'
import { findUser, handleFreeFor, searchHandles, setHandle, walletOfHandle } from '../services/user-store'
import { walletFromRequest } from './auth'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export const handles = new Hono()

/** Live prefix/fuzzy search for Pulse usernames while typing in Send (`GET /handles/search?q=ujjwal`). */
handles.get('/handles/search', (c) => {
  const q = c.req.query('q') ?? ''
  return c.json({ handles: searchHandles(q, 6) })
})

/** zack@pulse → wallet. Public, like a UPI id: anyone paying you needs it. */
handles.get('/handles/:name', (c) => {
  const name = normalizeHandle(c.req.param('name'))
  const wallet = handleProblem(name) ? null : walletOfHandle(name)
  if (!wallet) return fail(c, 404, 'not_found', `No one has ${name}@pulse.`)
  return c.json({ handle: name, skrName: findUser(wallet)?.skrName ?? null, wallet } satisfies HandleLookup)
})

/** Is a name free for the signed-in wallet? Signed out, it answers for anyone. */
handles.get('/handles/check/:name', async (c) => {
  const name = normalizeHandle(c.req.param('name'))
  const wallet = (await walletFromRequest(c.req.header('authorization'))) ?? ''
  const problem = handleProblem(name)
  const taken = !problem && !handleFreeFor(name, wallet)
  return c.json({
    available: !problem && !taken,
    handle: name,
    reason: problem ? handleProblemText[problem] : taken ? handleProblemText.taken : null,
  } satisfies HandleCheck)
})

/** wallet → its username, to show who paid or was paid. */
handles.get('/handles/by-wallet/:wallet', (c) => {
  const wallet = c.req.param('wallet')
  if (!BASE58.test(wallet)) return fail(c, 400, 'bad_request', 'That is not a wallet address.')
  const user = findUser(wallet)
  if (!user?.handle) return fail(c, 404, 'not_found', 'This wallet has no Pulse username.')
  return c.json({ handle: user.handle, skrName: user.skrName, wallet } satisfies HandleLookup)
})

/** Pick or change your own username. */
handles.put('/me/handle', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const body = (await c.req.json().catch(() => null)) as { handle?: unknown } | null
  const name = typeof body?.handle === 'string' ? normalizeHandle(body.handle) : ''
  const problem = handleProblem(name)
  if (problem) return fail(c, 400, 'bad_handle', handleProblemText[problem])
  if (!handleFreeFor(name, wallet)) return fail(c, 409, 'handle_taken', handleProblemText.taken)
  const user = setHandle(wallet, name, HANDLE_HOLD_MS)
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const flushStoreNow = (persist as { flushStoreNow?: (store: string) => Promise<boolean> }).flushStoreNow
  const saved = flushStoreNow
    ? await flushStoreNow('users')
    : await (persist as { flushPersistence?: () => Promise<void> }).flushPersistence?.().then(() => true)
  if (saved === false) {
    return fail(c, 503, 'storage_unavailable', 'Could not save your username right now. Please try again.')
  }
  void flushStoreNow?.('handle-holds')
  return c.json({ user })
})
