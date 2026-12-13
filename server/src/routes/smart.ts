import { Hono } from 'hono'

import type { FollowsResponse, SmartMoneyResponse, WalletProfile } from '../api-types'
import { fail, upstreamDown } from '../http'
import { getSmartMoney, getWalletProfile } from '../services/smart-money'
import { addFollow, listFollows, MAX_FOLLOWS, removeFollow } from '../services/user-store'
import { walletFromRequest } from './auth'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

export const smart = new Hono()

smart.get('/smart-money', async (c) => {
  try {
    return c.json((await getSmartMoney()) satisfies SmartMoneyResponse)
  } catch (error) {
    console.error('smart money failed', error)
    return upstreamDown(c)
  }
})

smart.get('/wallets/:address', async (c) => {
  const address = c.req.param('address')
  if (!ADDRESS.test(address)) return fail(c, 400, 'bad_address', 'That is not a valid wallet address.')
  try {
    return c.json((await getWalletProfile(address)) satisfies WalletProfile)
  } catch (error) {
    console.error('wallet profile failed', error)
    return upstreamDown(c)
  }
})

smart.get('/follows', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to follow wallets.')
  return c.json({ max: MAX_FOLLOWS, wallets: listFollows(user) } satisfies FollowsResponse)
})

smart.post('/follows', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to follow wallets.')
  const body = (await c.req.json().catch(() => null)) as { wallet?: unknown } | null
  if (typeof body?.wallet !== 'string' || !ADDRESS.test(body.wallet)) {
    return fail(c, 400, 'bad_address', 'That is not a valid wallet address.')
  }
  const result = addFollow(user, body.wallet)
  if (!result.ok)
    return fail(c, 409, 'follow_limit', `You can follow up to ${MAX_FOLLOWS} wallets. Unfollow one first.`)
  return c.json({ max: MAX_FOLLOWS, wallets: result.list } satisfies FollowsResponse)
})

smart.delete('/follows/:wallet', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to follow wallets.')
  return c.json({ max: MAX_FOLLOWS, wallets: removeFollow(user, c.req.param('wallet')) } satisfies FollowsResponse)
})
