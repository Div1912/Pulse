import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type { SwapOrder, SwapResult } from '../api-types'
import { fail, upstreamDown } from '../http'
import { lamportsToUsd, percentOfRaw, rawToDecimal, SOL_FEE_RESERVE, usdToLamports } from '../rules/amount'
import { effectiveBuyPrice, effectiveSellPrice, priceCheck } from '../rules/price-check'
import { solPriceUsd, tokenPools } from '../services/coingecko/rest'
import { execute, getOrder, JupiterError, USDC_MINT, type JupiterExecute } from '../services/jupiter'
import { buildFastSell, submitSigned, waitForConfirmation } from '../services/jupiter-build'
import { sendSigned } from '../services/transfer-build'
import { mintDecimals, solBalanceLamports, tokenBalanceRaw } from '../services/solana-rpc'
import { validateTradeSettings } from '../rules/trade-settings'
import { lossLimitReached } from '../rules/loss-limit'
import { limitPriceFor } from '../rules/shadow'
import { startShadow } from '../services/shadow-engine'
import { logTrade, tradesOf } from '../services/trade-store'
import { notifyTransaction } from '../services/tx-notify'
import { findUser } from '../services/user-store'
import { num } from '../services/token-safety'

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const QUOTE_LIFETIME_MS = 30_000
const MIN_USD = 1
const MAX_USD = 10_000
/** Minimum SOL needed for fast-sell priority fees + temporary WSOL rent; below this use Jupiter Ultra order (supports gasless). */
const MIN_FAST_SELL_SOL_LAMPORTS = 5_000_000n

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

interface MarketAsset {
  decimals: number
  pool: string | null
  priceUsd: number
  symbol: string
}

/** Resolve decimals, USD price, top pool, and symbol for USDC, SOL, or any Solana token. */
async function resolveMarketAsset(mint: string): Promise<MarketAsset | null> {
  if (mint === USDC_MINT) return { decimals: 6, pool: null, priceUsd: 1, symbol: 'USDC' }
  if (mint === WRAPPED_SOL) {
    const sol = (await solPriceUsd()).value.solana?.usd
    if (typeof sol !== 'number' || !(sol > 0)) return null
    return { decimals: 9, pool: null, priceUsd: sol, symbol: 'SOL' }
  }
  const [decimals, pools] = await Promise.all([mintDecimals(mint), tokenPools(mint)])
  const best = [...pools.value.data].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0]
  const priceUsd = num(best?.attributes.base_token_price_usd)
  if (priceUsd === null || !(priceUsd > 0)) return null
  return { decimals, pool: best?.attributes.address ?? null, priceUsd, symbol: symbolOf(pools.value, mint) }
}

/**
 * Swap any held `inputMint` (SOL, USDC, or any SPL token) into any `outputMint`.
 * Accepts either `percent` (1..100 of wallet's spendable balance) or `amountUsd`.
 */
swap.post('/swap/token-order', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    amountUsd?: unknown
    inputMint?: unknown
    outputMint?: unknown
    percent?: unknown
    priorityLevel?: unknown
    slippageBps?: unknown
    taker?: unknown
  } | null
  const settings = body
    ? validateTradeSettings(body)
    : { ok: true as const, value: { highSlippageWarning: false, priorityLevel: 'normal' as const, slippageBps: null } }
  if (!settings.ok) return fail(c, 400, 'bad_settings', settings.reason)
  const inputMint = typeof body?.inputMint === 'string' ? body.inputMint : ''
  const outputMint = typeof body?.outputMint === 'string' ? body.outputMint : ''
  const taker = typeof body?.taker === 'string' ? body.taker : ''
  const percent = typeof body?.percent === 'number' && Number.isInteger(body.percent) ? body.percent : null
  const amountUsd = typeof body?.amountUsd === 'number' ? body.amountUsd : Number.NaN

  if (!BASE58.test(inputMint) || !BASE58.test(outputMint) || !BASE58.test(taker) || inputMint === outputMint) {
    return fail(c, 400, 'bad_request', 'Choose two different tokens and a valid wallet address.')
  }
  const hasPercent = percent !== null && percent >= 1 && percent <= 100
  const hasUsd = Number.isFinite(amountUsd) && amountUsd >= MIN_USD && amountUsd <= MAX_USD
  if (!hasPercent && !hasUsd) {
    return fail(c, 400, 'bad_amount', `Choose an amount between $${MIN_USD} and $${MAX_USD}.`)
  }

  const isExitToBase = outputMint === USDC_MINT || outputMint === WRAPPED_SOL
  if (!isExitToBase) {
    const limit = findUser(taker)?.lossLimitUsd ?? null
    if (lossLimitReached(tradesOf(taker), limit, Date.now())) {
      return fail(c, 403, 'loss_limit', 'Daily loss limit reached. Buys resume at midnight. Selling still works.')
    }
  }

  try {
    const [inAsset, outAsset, rawBalance] = await Promise.all([
      resolveMarketAsset(inputMint),
      resolveMarketAsset(outputMint),
      inputMint === WRAPPED_SOL ? solBalanceLamports(taker) : tokenBalanceRaw(taker, inputMint),
    ])
    if (!inAsset || !outAsset) {
      return fail(c, 422, 'no_price', 'Pulse could not get a market price to check this swap against.')
    }

    const spendable =
      inputMint === WRAPPED_SOL ? (rawBalance > SOL_FEE_RESERVE ? rawBalance - SOL_FEE_RESERVE : 0n) : rawBalance
    if (spendable <= 0n) {
      return inputMint === WRAPPED_SOL
        ? fail(c, 409, 'low_sol', 'Not enough SOL above the 0.01 SOL network fee reserve.')
        : fail(c, 409, 'nothing_to_sell', `This wallet does not hold any ${inAsset.symbol}.`)
    }

    let amountRaw: bigint
    if (hasPercent && percent !== null) {
      amountRaw = percentOfRaw(spendable, percent)
      if (amountRaw <= 0n) return fail(c, 409, 'nothing_to_sell', 'That amount is too small to swap.')
    } else {
      const scaled =
        inputMint === USDC_MINT
          ? Math.round(amountUsd * 1_000_000)
          : inputMint === WRAPPED_SOL
            ? Number(usdToLamports(amountUsd, inAsset.priceUsd))
            : Math.round((amountUsd / inAsset.priceUsd) * 10 ** inAsset.decimals)
      if (!Number.isFinite(scaled) || scaled <= 0) {
        return fail(c, 400, 'bad_amount', 'Choose a larger swap amount.')
      }
      amountRaw = BigInt(scaled)
      if (amountRaw > spendable) {
        const haveTokens = rawToDecimal(spendable.toString(), inAsset.decimals)
        const haveUsd = (Number(spendable) / 10 ** inAsset.decimals) * inAsset.priceUsd
        return inputMint === WRAPPED_SOL
          ? fail(
              c,
              409,
              'low_sol',
              `Not enough SOL above the 0.01 SOL fee reserve. You can spend up to about $${Math.floor(haveUsd)} (${haveTokens} SOL).`,
            )
          : fail(
              c,
              409,
              'nothing_to_sell',
              `Not enough ${inAsset.symbol}. Your wallet holds ${haveTokens} ${inAsset.symbol} (about $${haveUsd.toFixed(2)}).`,
            )
      }
    }

    const spentTokens = Number(amountRaw) / 10 ** inAsset.decimals
    const spentUsd = spentTokens * inAsset.priceUsd

    let order: {
      outAmount: string
      requestId: string
      transaction: string
      feeBps?: number
      gasless?: boolean
      router?: string
    }
    let priorityFeeSol: number | null = null
    const wantsFastSell = hasPercent && isExitToBase && inputMint !== USDC_MINT && inputMint !== WRAPPED_SOL
    const solForFastSell = wantsFastSell ? await solBalanceLamports(taker).catch(() => 0n) : 0n
    const useFastSell = wantsFastSell && solForFastSell >= MIN_FAST_SELL_SOL_LAMPORTS
    if (useFastSell) {
      try {
        const fast = await buildFastSell({ amount: amountRaw.toString(), inputMint, outputMint, taker })
        order = {
          outAmount: fast.outAmount,
          requestId: `fast:${randomUUID()}`,
          router: 'Jupiter (fast)',
          transaction: fast.transaction,
        }
        priorityFeeSol = Number(fast.priorityLamports) / 1e9
      } catch (error) {
        console.error('fast swap build failed, using a normal order', String(error))
        const normal = await getOrder({ amount: amountRaw.toString(), inputMint, outputMint, taker })
        if (!normal.transaction) {
          return fail(c, 422, 'no_route', normal.errorMessage ?? 'No route found for this swap right now.')
        }
        order = { ...normal, transaction: normal.transaction }
      }
    } else {
      const normal = await getOrder({ amount: amountRaw.toString(), inputMint, outputMint, taker })
      if (!normal.transaction) {
        return fail(c, 422, 'no_route', normal.errorMessage ?? 'No route found for this swap right now.')
      }
      order = { ...normal, transaction: normal.transaction }
    }

    const receiveAmount = rawToDecimal(order.outAmount, outAsset.decimals)
    const received = Number(order.outAmount) / 10 ** outAsset.decimals
    const jupPrice = effectiveBuyPrice(spentUsd, received, order)
    const check = priceCheck(jupPrice, outAsset.priceUsd)
    if (!check) return fail(c, 422, 'no_price', 'Pulse could not verify this price, so it stopped the swap.')
    if (!check.ok) {
      return fail(
        c,
        422,
        'price_mismatch',
        `The swap price is ${Math.abs(check.diffPct).toFixed(1)}% ${check.diffPct > 0 ? 'above' : 'below'} the market price, so Pulse stopped it.`,
      )
    }

    const payAmount = rawToDecimal(amountRaw.toString(), inAsset.decimals)
    const sellingToUsdc = outputMint === USDC_MINT
    const quoteAsset: 'usdc' | 'sol' = inputMint === WRAPPED_SOL || outputMint === WRAPPED_SOL ? 'sol' : 'usdc'
    const shadowPool = !isExitToBase ? outAsset.pool : inAsset.pool
    const canShadow = shadowPool !== null && (inputMint === USDC_MINT || inputMint === WRAPPED_SOL || isExitToBase)

    remember(order.requestId, {
      mint: sellingToUsdc ? inputMint : outputMint,
      shadow: canShadow
        ? {
            amountRaw: amountRaw.toString(),
            arrivalPrice: !isExitToBase ? outAsset.priceUsd : inAsset.priceUsd,
            decimals: !isExitToBase ? outAsset.decimals : inAsset.decimals,
            inputMint,
            jupFeeBps: typeof order.feeBps === 'number' ? order.feeBps : null,
            outputMint,
            payIn: quoteAsset,
            pool: shadowPool,
          }
        : null,
      side: sellingToUsdc ? 'sell' : 'buy',
      symbol: sellingToUsdc ? inAsset.symbol : outAsset.symbol,
      taker,
      tokens: sellingToUsdc ? spentTokens : received,
      usd: spentUsd,
    })

    return c.json({
      amountUsd: spentUsd,
      coingeckoPriceUsd: outAsset.priceUsd,
      diffPct: check.diffPct,
      feePct: typeof order.feeBps === 'number' ? order.feeBps / 100 : null,
      jupiterPriceUsd: jupPrice,
      mint: outputMint,
      payAmount,
      payMint: inputMint,
      paySymbol: inAsset.symbol,
      priorityFeeSol,
      quoteAsset,
      quoteExpiresAt: Date.now() + QUOTE_LIFETIME_MS,
      receiveAmount,
      receiveSymbol: outAsset.symbol,
      requestId: order.requestId,
      router: order.router ?? null,
      sellAmount: hasPercent ? payAmount : null,
      side: hasPercent && isExitToBase ? 'sell' : 'buy',
      transaction: order.transaction,
    } satisfies SwapOrder)
  } catch (error) {
    if (error instanceof JupiterError && error.status === 503) return fail(c, 503, 'swaps_off', error.message)
    console.error('token swap order failed', error)
    return upstreamDown(c)
  }
})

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
    const jupPrice = effectiveBuyPrice(spentUsd, received, order)
    const check = priceCheck(jupPrice, cgPrice)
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
      jupiterPriceUsd: jupPrice,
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
    // Sells with enough SOL use a high priority fee so they land in a crash (plan §07).
    // Wallets with < 0.005 SOL (or if the fast build fails) use Jupiter's normal Ultra order, which handles
    // rent/gas automatically (including gasless swaps) and executes via Jupiter's native landing engine.
    const outputMint = toSol ? WRAPPED_SOL : USDC_MINT
    let order: {
      outAmount: string
      requestId: string
      transaction: string
      feeBps?: number
      gasless?: boolean
      router?: string
    }
    let priorityFeeSol: number | null = null
    const sellerSol = await solBalanceLamports(taker).catch(() => 0n)
    if (sellerSol >= MIN_FAST_SELL_SOL_LAMPORTS) {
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
    } else {
      const normal = await getOrder({ amount: sellRaw.toString(), inputMint: mint, outputMint, taker })
      if (!normal.transaction) {
        return fail(c, 422, 'no_route', normal.errorMessage ?? 'No route found for this swap right now.')
      }
      order = { ...normal, transaction: normal.transaction }
    }

    const sellAmount = rawToDecimal(sellRaw.toString(), decimals)
    const receivedUsd = toSol ? lamportsToUsd(BigInt(order.outAmount), solUsd) : Number(order.outAmount) / 1_000_000
    const soldTokens = Number(sellRaw) / 10 ** decimals
    const jupSellPrice = effectiveSellPrice(receivedUsd, soldTokens, order)
    const check = priceCheck(jupSellPrice, cgPrice)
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
      jupiterPriceUsd: jupSellPrice,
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

/** Plain-words reason for a failed send, so the person knows whether to just retry. */
export function sendFailureMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  if (/slippage|0x1771|6001|price moved|exceeded/i.test(raw)) {
    return 'The price moved too fast while signing, so the swap was stopped. Nothing was spent. Tap Sell again for a fresh price.'
  }
  if (/blockhash|expired|not found/i.test(raw)) {
    return 'The quote expired before it landed. Nothing was spent. Tap Sell again for a fresh quote.'
  }
  if (/insufficient|0x1|lamports/i.test(raw)) {
    return 'Not enough SOL for the network fee. Add a little SOL (about $0.10) and try again.'
  }
  if (/signature/i.test(raw)) {
    return 'The wallet signature was not accepted. Nothing was spent. Please try again.'
  }
  return 'Could not send the swap. Nothing was spent. Please try again in a moment.'
}

/**
 * A fast sell: send through Jupiter's landing service, then wait for the chain to confirm it.
 * If Jupiter's landing service refuses or is down, the same signed transaction goes straight to the Solana RPC.
 */
async function executeFast(signedTransaction: string): Promise<JupiterExecute> {
  let signature: string | undefined
  try {
    signature = (await submitSigned(signedTransaction)).signature
  } catch (jupError) {
    console.error('fast sell: jupiter submit refused, trying RPC', String(jupError))
    try {
      signature = await sendSigned(signedTransaction)
    } catch (rpcError) {
      // Surface the most useful reason to the caller.
      throw rpcError instanceof Error ? rpcError : jupError
    }
  }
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
      const qty = order.tokens.toLocaleString('en-US', { maximumFractionDigits: 6 })
      const usdText = Number.isFinite(order.usd) && order.usd > 0 ? ` ($${order.usd.toFixed(2)})` : ''
      notifyTransaction({
        caption: `${order.side === 'buy' ? 'Bought' : 'Sold'} ${qty} ${order.symbol}${usdText} · updated in Pulse Portfolio`,
        mint: order.mint,
        screen: 'portfolio',
        signature: result.signature ?? null,
        symbol: order.symbol,
        title: `${order.side === 'buy' ? 'Bought' : 'Sold'} ${order.symbol}`,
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
    if (!ok) {
      console.error('swap execute rejected by jupiter', {
        code: result.code,
        error: result.error,
        sig: result.signature,
      })
    }
    const failReason = result.error ? ` (${result.error})` : ''
    return c.json({
      message: ok ? null : `The swap did not go through${failReason}. Your funds were not spent.`,
      outputAmountRaw: ok ? (result.outputAmountResult ?? result.totalOutputAmount ?? null) : null,
      signature: result.signature ?? null,
      status: ok ? 'success' : 'failed',
    } satisfies SwapResult)
  } catch (error) {
    console.error('swap execute failed', error)
    return fail(c, 502, 'execute_failed', sendFailureMessage(error))
  }
})
