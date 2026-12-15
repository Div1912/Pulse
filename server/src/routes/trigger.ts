import { getBase58Decoder } from '@solana/kit'
import { Hono } from 'hono'

import type { ExitsResponse, TriggerCancel, TriggerCraft, TriggerSession } from '../api-types'
import { fail } from '../http'
import {
  MIN_ORDER_USD,
  ORDER_DAYS,
  orderLevels,
  parseExactExit,
  parseExitChoice,
  signatureBytes,
  type ExitChoice,
} from '../rules/trigger'
import { tokenPools } from '../services/coingecko/rest'
import { exitFor, exitsOf, removeExit, setExit } from '../services/exit-store'
import { USDC_MINT } from '../services/jupiter'
import {
  challenge,
  confirmCancel,
  craftDeposit,
  createPriceOrder,
  ensureVault,
  refresh,
  startCancel,
  TriggerError,
  verify,
} from '../services/jupiter-trigger'
import { mintDecimals, tokenBalanceRaw } from '../services/solana-rpc'
import { num } from '../services/token-safety'
import { walletFromRequest } from './auth'

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const PENDING_MS = 5 * 60_000

/** Deposits crafted and waiting for the wallet's signature: what the order will be, keyed by Jupiter's request id. */
const pending = new Map<
  string,
  { at: number; amount: string; choice: ExitChoice; mint: string; priceUsd: number; symbol: string; user: string }
>()

function sweep() {
  const now = Date.now()
  for (const [id, p] of pending) if (now - p.at > PENDING_MS) pending.delete(id)
}

const jupToken = (header: string | undefined) => (header && header.length > 20 ? header : null)

function triggerFail(c: Parameters<typeof fail>[0], error: unknown, fallback: string) {
  if (error instanceof TriggerError) {
    console.error('jupiter trigger failed', error.message)
    if (error.status === 401) return fail(c, 401, 'jupiter_session', 'Your Jupiter session expired. Please try again.')
    if (error.status === 400) return fail(c, 400, 'jupiter_rejected', `Jupiter did not accept the order. ${fallback}`)
  } else console.error('jupiter trigger failed', error)
  return fail(c, 502, 'jupiter_failed', fallback)
}

async function priceOf(mint: string) {
  const pools = await tokenPools(mint)
  const best = [...pools.value.data].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0]
  const price = num(best?.attributes.base_token_price_usd)
  const symbol = pools.value.included?.find((t) => t.attributes.address === mint)?.attributes.symbol ?? 'TOKEN'
  return { price: price !== null && price > 0 ? price : null, symbol }
}

export const trigger = new Hono()

/** Step 1 of the Jupiter session: a text for the wallet to sign. */
trigger.post('/trigger/auth/challenge', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  try {
    const res = await challenge(user)
    return c.json({ challenge: res.challenge })
  } catch (error) {
    return triggerFail(c, error, 'Could not reach Jupiter. Try again.')
  }
})

/** Step 2: the signed text becomes a Jupiter session (kept by the app) and the vault is made ready. */
trigger.post('/trigger/auth/verify', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const body = (await c.req.json().catch(() => null)) as { signature?: unknown } | null
  const sig = Array.isArray(body?.signature) ? signatureBytes(body.signature as number[]) : null
  if (!sig) return fail(c, 400, 'bad_request', 'The wallet signature was missing.')
  try {
    const tokens = await verify(user, getBase58Decoder().decode(sig))
    await ensureVault(tokens.accessToken)
    return c.json({
      accessToken: tokens.accessToken,
      expiresAt: tokens.expiresAt,
      refreshToken: tokens.refreshToken,
    } satisfies TriggerSession)
  } catch (error) {
    return triggerFail(c, error, 'Could not start a Jupiter session. Try again.')
  }
})

trigger.post('/trigger/auth/refresh', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const body = (await c.req.json().catch(() => null)) as { refreshToken?: unknown } | null
  if (typeof body?.refreshToken !== 'string') return fail(c, 400, 'bad_request', 'Missing refresh token.')
  try {
    const t = await refresh(body.refreshToken)
    return c.json({
      accessToken: t.accessToken,
      expiresAt: t.expiresAt,
      refreshToken: t.refreshToken,
    } satisfies TriggerSession)
  } catch (error) {
    return triggerFail(c, error, 'Could not refresh the Jupiter session.')
  }
})

/** Crafts the vault deposit for a TP/SL (OCO) or trailing-stop order on what the user holds of `mint`. */
trigger.post('/trigger/craft', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const token = jupToken(c.req.header('x-jupiter-token'))
  if (!token) return fail(c, 401, 'jupiter_session', 'Your Jupiter session expired. Please try again.')
  const body = (await c.req.json().catch(() => null)) as {
    amountRaw?: unknown
    mint?: unknown
    slPct?: unknown
    slPriceUsd?: unknown
    tpPct?: unknown
    tpPriceUsd?: unknown
    trailPct?: unknown
  } | null
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  if (!MINT.test(mint)) return fail(c, 400, 'bad_mint', 'That is not a valid token address.')
  const hasExact =
    body !== null &&
    ((body.slPriceUsd !== undefined && body.slPriceUsd !== null) ||
      (body.tpPriceUsd !== undefined && body.tpPriceUsd !== null))
  const presetChoice = !hasExact && body ? parseExitChoice(body) : null
  if (!hasExact && !presetChoice) {
    return fail(c, 400, 'bad_level', 'Choose one of the listed take-profit / stop-loss or trailing levels.')
  }

  try {
    const [{ price, symbol }, held, decimals] = await Promise.all([
      priceOf(mint),
      tokenBalanceRaw(user, mint),
      mintDecimals(mint),
    ])
    if (price === null) return fail(c, 422, 'no_price', 'Pulse could not get a price to set the order from.')

    let choice: ExitChoice
    if (hasExact && body) {
      const parsed = parseExactExit(body, price)
      if (!parsed.ok) return fail(c, 400, 'bad_level', parsed.reason)
      choice = parsed.value
    } else {
      choice = presetChoice!
    }

    // The order covers what was just bought (or everything held, if less): never more than the wallet has.
    const asked = typeof body?.amountRaw === 'string' && /^\d+$/.test(body.amountRaw) ? BigInt(body.amountRaw) : held
    const amount = asked < held ? asked : held
    if (amount <= 0n)
      return fail(c, 422, 'nothing_held', 'This wallet holds none of this token yet. Try again in a moment.')
    const valueUsd = (Number(amount) / 10 ** decimals) * price
    if (valueUsd < MIN_ORDER_USD) {
      return fail(
        c,
        422,
        'too_small',
        `Jupiter orders need at least $${MIN_ORDER_USD}. This position is worth about $${valueUsd.toFixed(2)}.`,
      )
    }

    sweep()
    const res = await craftDeposit(token, {
      amount: amount.toString(),
      inputMint: mint,
      outputMint: USDC_MINT,
      subType: choice.kind === 'trail' ? 'single' : 'oco',
      userAddress: user,
    })
    pending.set(res.requestId, {
      amount: amount.toString(),
      at: Date.now(),
      choice,
      mint,
      priceUsd: price,
      symbol,
      user,
    })
    const levels = orderLevels(choice, price)
    const summary =
      choice.kind === 'exact_oco'
        ? `Jupiter sells your ${symbol} for USDC at TP $${choice.tpPriceUsd.toPrecision(4)} or SL $${choice.slPriceUsd.toPrecision(4)}, even with Pulse closed.`
        : choice.kind === 'oco'
          ? `Jupiter sells your ${symbol} for USDC at +${choice.tpPct}% or −${choice.slPct}%, even with Pulse closed.`
          : `Jupiter sells your ${symbol} for USDC if it falls ${choice.trailPct}% from its high, even with Pulse closed.`
    return c.json({
      requestId: res.requestId,
      slPriceUsd: levels.kind === 'oco' ? levels.slPriceUsd : null,
      summary,
      tpPriceUsd: levels.kind === 'oco' ? levels.tpPriceUsd : null,
      transaction: res.transaction,
    } satisfies TriggerCraft)
  } catch (error) {
    return triggerFail(c, error, 'Could not prepare the Jupiter order. Your Pulse alert exits still work.')
  }
})

/** Sends the signed deposit with the order. Jupiter lands the deposit and the order goes live. */
trigger.post('/trigger/orders', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const token = jupToken(c.req.header('x-jupiter-token'))
  if (!token) return fail(c, 401, 'jupiter_session', 'Your Jupiter session expired. Please try again.')
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  if (typeof body?.requestId !== 'string' || typeof body.signedTransaction !== 'string') {
    return fail(c, 400, 'bad_request', 'Missing signed deposit.')
  }
  const p = pending.get(body.requestId)
  if (!p || p.user !== user) return fail(c, 410, 'expired', 'That order request expired. Please set it again.')
  pending.delete(body.requestId)

  try {
    const order = await createPriceOrder(token, {
      depositRequestId: body.requestId,
      depositSignedTx: body.signedTransaction,
      expiresAt: Date.now() + ORDER_DAYS * 24 * 60 * 60_000,
      inputAmount: p.amount,
      inputMint: p.mint,
      order: orderLevels(p.choice, p.priceUsd),
      outputMint: USDC_MINT,
      userPubkey: user,
    })
    const levels = orderLevels(p.choice, p.priceUsd)
    const slPct =
      p.choice.kind === 'oco'
        ? p.choice.slPct
        : p.choice.kind === 'exact_oco'
          ? Math.round(((p.priceUsd - p.choice.slPriceUsd) / p.priceUsd) * 1000) / 10
          : null
    const tpPct =
      p.choice.kind === 'oco'
        ? p.choice.tpPct
        : p.choice.kind === 'exact_oco'
          ? Math.round(((p.choice.tpPriceUsd - p.priceUsd) / p.priceUsd) * 1000) / 10
          : null
    setExit(user, {
      basePriceUsd: p.priceUsd,
      mint: p.mint,
      orderId: order.id,
      slPct,
      slPriceUsd: levels.kind === 'oco' ? levels.slPriceUsd : null,
      symbol: p.symbol,
      tpPct,
      tpPriceUsd: levels.kind === 'oco' ? levels.tpPriceUsd : null,
      trailPct: p.choice.kind === 'trail' ? p.choice.trailPct : null,
    })
    return c.json({ exits: exitsOf(user) } satisfies ExitsResponse)
  } catch (error) {
    return triggerFail(
      c,
      error,
      'Jupiter did not create the order. Nothing was moved unless your wallet history shows it.',
    )
  }
})

/** Cancelling moves the tokens back from the vault: Jupiter returns a withdrawal for the wallet to sign. */
trigger.post('/trigger/orders/:mint/cancel', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const token = jupToken(c.req.header('x-jupiter-token'))
  if (!token) return fail(c, 401, 'jupiter_session', 'Your Jupiter session expired. Please try again.')
  const exit = exitFor(user, c.req.param('mint'))
  if (!exit?.orderId) return fail(c, 404, 'no_order', 'There is no Jupiter order for this token.')
  try {
    const res = await startCancel(token, exit.orderId)
    return c.json({ requestId: res.requestId, transaction: res.transaction } satisfies TriggerCancel)
  } catch (error) {
    return triggerFail(c, error, 'Could not cancel the order right now.')
  }
})

trigger.post('/trigger/orders/:mint/confirm-cancel', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in again.')
  const token = jupToken(c.req.header('x-jupiter-token'))
  if (!token) return fail(c, 401, 'jupiter_session', 'Your Jupiter session expired. Please try again.')
  const mint = c.req.param('mint')
  const exit = exitFor(user, mint)
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  if (!exit?.orderId) return fail(c, 404, 'no_order', 'There is no Jupiter order for this token.')
  if (typeof body?.requestId !== 'string' || typeof body.signedTransaction !== 'string') {
    return fail(c, 400, 'bad_request', 'Missing signed withdrawal.')
  }
  try {
    await confirmCancel(token, exit.orderId, body.signedTransaction, body.requestId)
    removeExit(user, mint)
    return c.json({ exits: exitsOf(user) } satisfies ExitsResponse)
  } catch (error) {
    return triggerFail(c, error, 'The withdrawal did not go through. Try cancelling again.')
  }
})
