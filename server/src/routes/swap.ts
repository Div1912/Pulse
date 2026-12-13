import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type { SwapOrder, SwapResult } from '../api-types'
import { fail, upstreamDown } from '../http'
import { lamportsToUsd, percentOfRaw, rawToDecimal, SOL_FEE_RESERVE, usdToLamports } from '../rules/amount'
import { priceCheck } from '../rules/price-check'
import { solPriceUsd, tokenPools } from '../services/coingecko/rest'
import { execute, getOrder, JupiterError, USDC_MINT, type JupiterExecute } from '../services/jupiter'
import { buildFastSell, submitSigned, waitForConfirmation } from '../services/jupiter-build'
import { mintDecimals, solBalanceLamports, tokenBalanceRaw } from '../services/solana-rpc'
import { lossLimitReached } from '../rules/loss-limit'
import { limitPriceFor } from '../rules/shadow'
import { startShadow } from '../services/shadow-engine'
import { logTrade, tradesOf } from '../services/trade-store'
import { findUser } from '../services/user-store'
import { num } from '../services/token-safety'

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const QUOTE_LIFETIME_MS = 30_000
const MIN_USD = 1
const MAX_USD = 10_000

export const swap = new Hono()

/** Orders waiting for the wallet's signature; used to log the trade once Jupiter confirms it. */
const pending = new Map<
  string,
  {
    at: number
    mint: string
    side: 'buy' | 'sell'
    symbol: string
    taker: string
    tokens: number
    usd: number
    /** What Shadow Swap needs to price the same trade other ways. */
    shadow: {
      amountRaw: string
      arrivalPrice: number
      decimals: number
      inputMint: string
      jupFeeBps: number | null
      outputMint: string
      payIn: 'usdc' | 'sol'
      pool: string
    } | null
  }
>()
const PENDING_TTL_MS = 10 * 60_000

function remember(requestId: string, entry: Omit<NonNullable<ReturnType<typeof pending.get>>, 'at'>) {
  const now = Date.now()
  for (const [id, e] of pending) if (now - e.at > PENDING_TTL_MS) pending.delete(id)
  pending.set(requestId, { ...entry, at: now })
}

const symbolOf = (pools: { included?: { attributes: { address: string; symbol: string } }[] }, mint: string) =>
  pools.included?.find((t) => t.attributes.address === mint)?.attributes.symbol ?? 'TOKEN'

/** Buy `mint` with `amountUsd` paid in USDC (default) or SOL. The wallet signs; Pulse never holds keys. */
swap.post('/swap/order', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    amountUsd?: unknown
    mint?: unknown
    payWith?: unknown
    taker?: unknown
  } | null
  const withSol = body?.payWith === 'sol'
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  const taker = typeof body?.taker === 'string' ? body.taker : ''
  const amountUsd = typeof body?.amountUsd === 'number' ? body.amountUsd : Number.NaN
  if (!BASE58.test(mint) || !BASE58.test(taker)) return fail(c, 400, 'bad_request', 'Missing token or wallet address.')
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_USD || amountUsd > MAX_USD) {
    return fail(c, 400, 'bad_amount', `Choose an amount between $${MIN_USD} and $${MAX_USD}.`)
  }

  const limit = findUser(taker)?.lossLimitUsd ?? null
  if (lossLimitReached(tradesOf(taker), limit, Date.now())) {
    return fail(c, 403, 'loss_limit', 'Daily loss limit reached. Buys resume at midnight. Selling still works.')
  }

  try {
    const [decimals, pools] = await Promise.all([mintDecimals(mint), tokenPools(mint)])
    const best = [...pools.value.data].sort(
      (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
    )[0]
    const cgPrice = num(best?.attributes.base_token_price_usd)
    if (cgPrice === null)
      return fail(c, 422, 'no_price', 'Pulse could not get a market price to check this swap against.')

    // USDC has 6 decimals; amountUsd is whole cents at most. SOL is converted at CoinGecko's SOL price.
    let amountRaw: bigint
    let spentUsd = amountUsd
    if (withSol) {
      const sol = (await solPriceUsd()).value.solana?.usd
      if (typeof sol !== 'number' || !(sol > 0)) {
        return fail(c, 422, 'no_price', 'Pulse could not get the SOL price, so it cannot size this swap.')
      }
      amountRaw = usdToLamports(amountUsd, sol)
      spentUsd = lamportsToUsd(amountRaw, sol)
      const balance = await solBalanceLamports(taker)
      if (balance < amountRaw + SOL_FEE_RESERVE) {
        const have = Number(balance) / 1e9
        const maxUsd = Math.max(0, Math.floor(lamportsToUsd(balance - SOL_FEE_RESERVE, sol)))
        return fail(
          c,
          409,
          'low_sol',
          `Not enough SOL. This buy needs about ${(Number(amountRaw + SOL_FEE_RESERVE) / 1e9).toFixed(4)} SOL including network fees, and your wallet has ${have.toFixed(5)} SOL.${maxUsd >= MIN_USD ? ` You can buy up to about $${maxUsd} with SOL.` : ' Add SOL, or pay with USDC.'}`,
        )
      }
    } else {
      amountRaw = BigInt(Math.round(amountUsd * 1_000_000))
    }
    const order = await getOrder({
      amount: amountRaw.toString(),
      inputMint: withSol ? WRAPPED_SOL : USDC_MINT,
      outputMint: mint,
      taker,
    })
    if (!order.transaction) {
      return fail(c, 422, 'no_route', order.errorMessage ?? 'No route found for this swap right now.')
    }

    const receiveAmount = rawToDecimal(order.outAmount, decimals)
    const received = Number(order.outAmount) / 10 ** decimals
    const check = priceCheck(spentUsd / received, cgPrice)
    if (!check) return fail(c, 422, 'no_price', 'Pulse could not verify this price, so it stopped the swap.')
    if (!check.ok) {
      return fail(
        c,
        422,
        'price_mismatch',
        `The swap price is ${Math.abs(check.diffPct).toFixed(1)}% ${check.diffPct > 0 ? 'above' : 'below'} the market price, so Pulse stopped it.`,
      )
    }

    remember(order.requestId, {
      mint,
      shadow: best
        ? {
            amountRaw: amountRaw.toString(),
            arrivalPrice: cgPrice,
            decimals,
            inputMint: withSol ? WRAPPED_SOL : USDC_MINT,
            jupFeeBps: typeof order.feeBps === 'number' ? order.feeBps : null,
            outputMint: mint,
            payIn: withSol ? 'sol' : 'usdc',
            pool: best.attributes.address,
          }
        : null,
      side: 'buy',
      symbol: symbolOf(pools.value, mint),
      taker,
      tokens: received,
      usd: spentUsd,
    })
    return c.json({
      amountUsd,
      coingeckoPriceUsd: cgPrice,
      diffPct: check.diffPct,
      feePct: typeof order.feeBps === 'number' ? order.feeBps / 100 : null,
      jupiterPriceUsd: spentUsd / received,
      mint,
      payAmount: rawToDecimal(amountRaw.toString(), withSol ? 9 : 6),
      quoteAsset: withSol ? 'sol' : 'usdc',
      quoteExpiresAt: Date.now() + QUOTE_LIFETIME_MS,
      receiveAmount,
      requestId: order.requestId,
      router: order.router ?? null,
      priorityFeeSol: null,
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

/** Sell `percent` % of what the wallet holds of `mint`, for USDC (default) or SOL. Sells skip the safety confirm (PRODUCT S9). */
swap.post('/swap/sell-order', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    mint?: unknown
    percent?: unknown
    receiveIn?: unknown
    taker?: unknown
  } | null
  const toSol = body?.receiveIn === 'sol'
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  const taker = typeof body?.taker === 'string' ? body.taker : ''
  const percent = typeof body?.percent === 'number' ? body.percent : Number.NaN
  if (!BASE58.test(mint) || !BASE58.test(taker)) return fail(c, 400, 'bad_request', 'Missing token or wallet address.')
  if (!SELL_PERCENTS.includes(percent)) return fail(c, 400, 'bad_amount', 'Choose 25%, 50%, 75% or 100%.')
  if (mint === USDC_MINT && !toSol) return fail(c, 400, 'bad_request', 'USDC cannot be sold for USDC.')
  if (mint === WRAPPED_SOL) return fail(c, 400, 'bad_request', 'SOL is the asset you pay fees in; sell other tokens.')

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
    let solUsd = 0
    if (toSol) {
      const sol = (await solPriceUsd()).value.solana?.usd
      if (typeof sol !== 'number' || !(sol > 0)) {
        return fail(c, 422, 'no_price', 'Pulse could not get the SOL price, so it cannot check this swap.')
      }
      solUsd = sol
    }
    // Sells use a high priority fee so they land in a crash (plan §07). If the fast build fails, Jupiter's normal
    // order (its own fee strategy) is used instead, so a sell is never blocked by it.
    const outputMint = toSol ? WRAPPED_SOL : USDC_MINT
    let order: { outAmount: string; requestId: string; transaction: string; feeBps?: number; router?: string }
    let priorityFeeSol: number | null = null
    try {
      const fast = await buildFastSell({ amount: sellRaw.toString(), inputMint: mint, outputMint, taker })
      order = {
        outAmount: fast.outAmount,
        requestId: `fast:${randomUUID()}`,
        router: 'Jupiter (fast)',
        transaction: fast.transaction,
      }
      priorityFeeSol = Number(fast.priorityLamports) / 1e9
    } catch (error) {
      console.error('fast sell build failed, using a normal order', String(error))
      const normal = await getOrder({ amount: sellRaw.toString(), inputMint: mint, outputMint, taker })
      if (!normal.transaction) {
        return fail(c, 422, 'no_route', normal.errorMessage ?? 'No route found for this swap right now.')
      }
      order = { ...normal, transaction: normal.transaction }
    }

    const sellAmount = rawToDecimal(sellRaw.toString(), decimals)
    const receivedUsd = toSol ? lamportsToUsd(BigInt(order.outAmount), solUsd) : Number(order.outAmount) / 1_000_000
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

    remember(order.requestId, {
      mint,
      shadow: best
        ? {
            amountRaw: sellRaw.toString(),
            arrivalPrice: cgPrice,
            decimals,
            inputMint: mint,
            jupFeeBps: typeof order.feeBps === 'number' ? order.feeBps : null,
            outputMint,
            payIn: toSol ? 'sol' : 'usdc',
            pool: best.attributes.address,
          }
        : null,
      side: 'sell',
      symbol: symbolOf(pools.value, mint),
      taker,
      tokens: soldTokens,
      usd: receivedUsd,
    })
    return c.json({
      amountUsd: receivedUsd,
      coingeckoPriceUsd: cgPrice,
      diffPct: check.diffPct,
      feePct: typeof order.feeBps === 'number' ? order.feeBps / 100 : null,
      jupiterPriceUsd: receivedUsd / soldTokens,
      mint,
      payAmount: sellAmount,
      quoteAsset: toSol ? 'sol' : 'usdc',
      quoteExpiresAt: Date.now() + QUOTE_LIFETIME_MS,
      receiveAmount: rawToDecimal(order.outAmount, toSol ? 9 : 6),
      requestId: order.requestId,
      router: order.router ?? null,
      sellAmount,
      priorityFeeSol,
      side: 'sell',
      transaction: order.transaction,
    } satisfies SwapOrder)
  } catch (error) {
    if (error instanceof JupiterError && error.status === 503) return fail(c, 503, 'swaps_off', error.message)
    console.error('sell order failed', error)
    return upstreamDown(c)
  }
})

/** A fast sell: send through Jupiter's landing service, then wait for the chain to confirm it. */
async function executeFast(signedTransaction: string): Promise<JupiterExecute> {
  const { signature } = await submitSigned(signedTransaction)
  if (!signature) return { status: 'Failed' }
  const landed = await waitForConfirmation(signature)
  // Unknown after 30 s: report it with the signature so the person can check the explorer instead of retrying blind.
  return landed === false ? { signature, status: 'Failed' } : { signature, status: 'Success' }
}

swap.post('/swap/execute', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown; signedTransaction?: unknown } | null
  if (typeof body?.requestId !== 'string' || typeof body.signedTransaction !== 'string') {
    return fail(c, 400, 'bad_request', 'Missing signed transaction.')
  }

  try {
    const result = body.requestId.startsWith('fast:')
      ? await executeFast(body.signedTransaction)
      : await execute({ requestId: body.requestId, signedTransaction: body.signedTransaction })
    const ok = result.status === 'Success'
    const order = pending.get(body.requestId)
    if (ok && order) {
      pending.delete(body.requestId)
      logTrade({
        at: Date.now(),
        mint: order.mint,
        side: order.side,
        signature: result.signature ?? null,
        symbol: order.symbol,
        tokens: order.tokens,
        usd: order.usd,
        wallet: order.taker,
      })
      if (order.shadow) {
        void startShadow({
          ...order.shadow,
          at: Date.now(),
          id: body.requestId,
          limitPrice: limitPriceFor(order.side, order.shadow.arrivalPrice),
          mint: order.mint,
          side: order.side,
          signature: result.signature ?? null,
          symbol: order.symbol,
          tokens: order.tokens,
          usd: order.usd,
          wallet: order.taker,
        }).catch((error: unknown) => console.error('shadow start failed', String(error)))
      }
    }
    return c.json({
      message: ok ? null : 'The swap did not go through. Your funds were not spent.',
      outputAmountRaw: ok ? (result.outputAmountResult ?? result.totalOutputAmount ?? null) : null,
      signature: result.signature ?? null,
      status: ok ? 'success' : 'failed',
    } satisfies SwapResult)
  } catch (error) {
    console.error('swap execute failed', error)
    return fail(c, 502, 'execute_failed', 'Could not send the swap. Check your wallet history before trying again.')
  }
})
