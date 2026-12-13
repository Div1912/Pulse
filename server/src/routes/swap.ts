import { Hono } from 'hono'

import type { SwapOrder, SwapResult } from '../api-types'
import { fail, upstreamDown } from '../http'
import { percentOfRaw, rawToDecimal } from '../rules/amount'
import { priceCheck } from '../rules/price-check'
import { tokenPools } from '../services/coingecko/rest'
import { execute, getOrder, JupiterError, USDC_MINT } from '../services/jupiter'
import { mintDecimals, tokenBalanceRaw } from '../services/solana-rpc'
import { num } from '../services/token-safety'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const QUOTE_LIFETIME_MS = 30_000
const MIN_USD = 1
const MAX_USD = 10_000

export const swap = new Hono()

/** Buy `mint` with `amountUsd` of USDC. The wallet signs; Pulse never holds keys. */
swap.post('/swap/order', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { amountUsd?: unknown; mint?: unknown; taker?: unknown } | null
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  const taker = typeof body?.taker === 'string' ? body.taker : ''
  const amountUsd = typeof body?.amountUsd === 'number' ? body.amountUsd : Number.NaN
  if (!BASE58.test(mint) || !BASE58.test(taker)) return fail(c, 400, 'bad_request', 'Missing token or wallet address.')
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_USD || amountUsd > MAX_USD) {
    return fail(c, 400, 'bad_amount', `Choose an amount between $${MIN_USD} and $${MAX_USD}.`)
  }

  try {
    const [decimals, pools] = await Promise.all([mintDecimals(mint), tokenPools(mint)])
    const best = [...pools.value.data].sort(
      (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
    )[0]
    const cgPrice = num(best?.attributes.base_token_price_usd)
    if (cgPrice === null)
      return fail(c, 422, 'no_price', 'Pulse could not get a market price to check this swap against.')

    // USDC has 6 decimals; amountUsd is whole cents at most.
    const amount = String(Math.round(amountUsd * 1_000_000))
    const order = await getOrder({ amount, inputMint: USDC_MINT, outputMint: mint, taker })
    if (!order.transaction) {
      return fail(c, 422, 'no_route', order.errorMessage ?? 'No route found for this swap right now.')
    }

    const receiveAmount = rawToDecimal(order.outAmount, decimals)
    const received = Number(order.outAmount) / 10 ** decimals
    const check = priceCheck(amountUsd / received, cgPrice)
    if (!check) return fail(c, 422, 'no_price', 'Pulse could not verify this price, so it stopped the swap.')
    if (!check.ok) {
      return fail(
        c,
        422,
        'price_mismatch',
        `The swap price is ${Math.abs(check.diffPct).toFixed(1)}% ${check.diffPct > 0 ? 'above' : 'below'} the market price, so Pulse stopped it.`,
      )
    }

    return c.json({
      amountUsd,
      coingeckoPriceUsd: cgPrice,
      diffPct: check.diffPct,
      feePct: typeof order.feeBps === 'number' ? order.feeBps / 100 : null,
      jupiterPriceUsd: amountUsd / received,
      mint,
      quoteExpiresAt: Date.now() + QUOTE_LIFETIME_MS,
      receiveAmount,
      requestId: order.requestId,
      router: order.router ?? null,
      sellAmount: null,
      side: 'buy',
      transaction: order.transaction,
    } satisfies SwapOrder)
  } catch (error) {
    if (error instanceof JupiterError && error.status === 503) return fail(c, 503, 'swaps_off', error.message)
    console.error('swap order failed', error)
    return upstreamDown(c)
  }
})

const SELL_PERCENTS = [25, 50, 75, 100]

/** Sell `percent` % of what the wallet holds of `mint`, for USDC. Sells skip the safety confirm (PRODUCT S9). */
swap.post('/swap/sell-order', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { mint?: unknown; percent?: unknown; taker?: unknown } | null
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  const taker = typeof body?.taker === 'string' ? body.taker : ''
  const percent = typeof body?.percent === 'number' ? body.percent : Number.NaN
  if (!BASE58.test(mint) || !BASE58.test(taker)) return fail(c, 400, 'bad_request', 'Missing token or wallet address.')
  if (!SELL_PERCENTS.includes(percent)) return fail(c, 400, 'bad_amount', 'Choose 25%, 50%, 75% or 100%.')
  if (mint === USDC_MINT) return fail(c, 400, 'bad_request', 'USDC cannot be sold for USDC.')

  try {
    const [decimals, pools, balance] = await Promise.all([
      mintDecimals(mint),
      tokenPools(mint),
      tokenBalanceRaw(taker, mint),
    ])
    if (balance <= 0n) return fail(c, 409, 'nothing_to_sell', 'This wallet does not hold that token.')
    const best = [...pools.value.data].sort(
      (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
    )[0]
    const cgPrice = num(best?.attributes.base_token_price_usd)
    if (cgPrice === null)
      return fail(c, 422, 'no_price', 'Pulse could not get a market price to check this swap against.')

    const sellRaw = percentOfRaw(balance, percent)
    if (sellRaw <= 0n) return fail(c, 409, 'nothing_to_sell', 'That amount is too small to sell.')
    const order = await getOrder({ amount: sellRaw.toString(), inputMint: mint, outputMint: USDC_MINT, taker })
    if (!order.transaction) {
      return fail(c, 422, 'no_route', order.errorMessage ?? 'No route found for this swap right now.')
    }

    const sellAmount = rawToDecimal(sellRaw.toString(), decimals)
    const receivedUsd = Number(order.outAmount) / 1_000_000
    const soldTokens = Number(sellRaw) / 10 ** decimals
    const check = priceCheck(receivedUsd / soldTokens, cgPrice)
    if (!check) return fail(c, 422, 'no_price', 'Pulse could not verify this price, so it stopped the swap.')
    if (!check.ok) {
      return fail(
        c,
        422,
        'price_mismatch',
        `The swap price is ${Math.abs(check.diffPct).toFixed(1)}% ${check.diffPct > 0 ? 'above' : 'below'} the market price, so Pulse stopped it.`,
      )
    }

    return c.json({
      amountUsd: receivedUsd,
      coingeckoPriceUsd: cgPrice,
      diffPct: check.diffPct,
      feePct: typeof order.feeBps === 'number' ? order.feeBps / 100 : null,
      jupiterPriceUsd: receivedUsd / soldTokens,
      mint,
      quoteExpiresAt: Date.now() + QUOTE_LIFETIME_MS,
      receiveAmount: rawToDecimal(order.outAmount, 6),
      requestId: order.requestId,
      router: order.router ?? null,
      sellAmount,
      side: 'sell',
      transaction: order.transaction,
    } satisfies SwapOrder)
  } catch (error) {
    if (error instanceof JupiterError && error.status === 503) return fail(c, 503, 'swaps_off', error.message)
    console.error('sell order failed', error)
    return upstreamDown(c)
  }
})

swap.post('/swap/execute', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  if (typeof body?.requestId !== 'string' || typeof body.signedTransaction !== 'string') {
    return fail(c, 400, 'bad_request', 'Missing signed transaction.')
  }

  try {
    const result = await execute({ requestId: body.requestId, signedTransaction: body.signedTransaction })
    const ok = result.status === 'Success'
    return c.json({
      message: ok ? null : 'The swap did not go through. Your funds were not spent.',
      signature: result.signature ?? null,
      status: ok ? 'success' : 'failed',
    } satisfies SwapResult)
  } catch (error) {
    console.error('swap execute failed', error)
    return fail(c, 502, 'execute_failed', 'Could not send the swap. Check your wallet history before trying again.')
  }
})
