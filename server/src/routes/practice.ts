import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type { PracticeFillResult, PracticeResponse, SwapOrder } from '../api-types'
import { fail, upstreamDown } from '../http'
import { rawToDecimal } from '../rules/amount'
import { applyBuy, applySell, sellTokens, valueBook, type PracticeBook } from '../rules/practice'
import { priceCheck } from '../rules/price-check'
import { tokenPools } from '../services/coingecko/rest'
import { getOrder, JupiterError, USDC_MINT } from '../services/jupiter'
import { bookOf, resetBook, saveBook } from '../services/practice-store'
import { mintDecimals } from '../services/solana-rpc'
import { num } from '../services/token-safety'
import { walletFromRequest } from './auth'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const QUOTE_LIFETIME_MS = 30_000
const SELL_PERCENTS = [25, 50, 75, 100]

export const practice = new Hono()

/** Quotes waiting for the person's confirm. A fill uses the exact quote they saw. */
const pending = new Map<
  string,
  { expires: number; mint: string; side: 'buy' | 'sell'; symbol: string; tokens: number; usd: number; wallet: string }
>()

async function marketOf(mint: string) {
  const pools = await tokenPools(mint)
  const best = [...pools.value.data].sort(
    (a, b) => (num(b.attributes.reserve_in_usd) ?? 0) - (num(a.attributes.reserve_in_usd) ?? 0),
  )[0]
  const symbol = pools.value.included?.find((t) => t.attributes.address === mint)?.attributes.symbol ?? 'TOKEN'
  return { priceUsd: num(best?.attributes.base_token_price_usd), symbol }
}

async function respond(book: PracticeBook): Promise<PracticeResponse> {
  const prices: Record<string, number | null> = {}
  await Promise.all(
    book.lots.map(async (l) => {
      prices[l.mint] = await marketOf(l.mint)
        .then((m) => m.priceUsd)
        .catch(() => null)
    }),
  )
  const v = valueBook(book, prices)
  return { ...v, trades: [...book.trades].reverse() }
}

practice.get('/practice', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  return c.json(await respond(bookOf(wallet)))
})

practice.post('/practice/reset', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  return c.json(await respond(resetBook(wallet)))
})

/**
 * A practice quote: Jupiter's real mainnet route for the same size, checked against CoinGecko like a real swap.
 * Buys spend practice USDC; sells receive practice USDC. Nothing is signed or sent.
 */
practice.post('/practice/order', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  const body = (await c.req.json().catch(() => null)) as {
    amountUsd?: unknown
    mint?: unknown
    percent?: unknown
    side?: unknown
  } | null
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  const side = body?.side === 'sell' ? 'sell' : 'buy'
  if (!BASE58.test(mint) || mint === USDC_MINT) return fail(c, 400, 'bad_request', 'Choose a token to practice with.')
  const book = bookOf(wallet)

  let sellTok = 0
  let amountUsd = 0
  if (side === 'buy') {
    amountUsd = typeof body?.amountUsd === 'number' ? body.amountUsd : Number.NaN
    if (!Number.isFinite(amountUsd) || amountUsd < 1) return fail(c, 400, 'bad_amount', 'Choose at least $1.')
    if (amountUsd > book.cashUsd) {
      return fail(c, 409, 'low_cash', `Practice cash left: $${book.cashUsd.toFixed(2)}. Sell or reset to buy more.`)
    }
  } else {
    const percent = typeof body?.percent === 'number' ? body.percent : Number.NaN
    if (!SELL_PERCENTS.includes(percent)) return fail(c, 400, 'bad_amount', 'Choose 25%, 50%, 75% or 100%.')
    sellTok = sellTokens(book, mint, percent)
    if (!(sellTok > 0)) return fail(c, 409, 'nothing_to_sell', 'Your practice book does not hold that token.')
  }

  try {
    const [decimals, market] = await Promise.all([mintDecimals(mint), marketOf(mint)])
    if (market.priceUsd === null) {
      return fail(c, 422, 'no_price', 'Pulse could not get a market price to check this trade against.')
    }
    const usdcRaw = BigInt(Math.round(amountUsd * 1_000_000))
    const sellRaw = BigInt(Math.floor(sellTok * 10 ** decimals))
    if (side === 'sell' && sellRaw <= 0n) return fail(c, 409, 'nothing_to_sell', 'That amount is too small to sell.')
    const order = await getOrder(
      side === 'buy'
        ? { amount: usdcRaw.toString(), inputMint: USDC_MINT, outputMint: mint }
        : { amount: sellRaw.toString(), inputMint: mint, outputMint: USDC_MINT },
    )
    if (!order.outAmount || order.outAmount === '0') {
      return fail(c, 422, 'no_route', order.errorMessage ?? 'Jupiter found no route for this trade right now.')
    }

    const tokens = side === 'buy' ? Number(order.outAmount) / 10 ** decimals : Number(sellRaw) / 10 ** decimals
    const usd = side === 'buy' ? amountUsd : Number(order.outAmount) / 1_000_000
    const check = priceCheck(usd / tokens, market.priceUsd)
    if (!check) return fail(c, 422, 'no_price', 'Pulse could not verify this price, so it stopped the trade.')
    if (!check.ok) {
      return fail(
        c,
        422,
        'price_mismatch',
        `The route price is ${Math.abs(check.diffPct).toFixed(1)}% ${check.diffPct > 0 ? 'above' : 'below'} the market price, so Pulse stopped it.`,
      )
    }

    const requestId = `practice:${randomUUID()}`
    const now = Date.now()
    for (const [id, p] of pending) if (p.expires < now) pending.delete(id)
    pending.set(requestId, {
      expires: now + QUOTE_LIFETIME_MS,
      mint,
      side,
      symbol: market.symbol,
      tokens,
      usd,
      wallet,
    })
    const tokenText =
      side === 'buy' ? rawToDecimal(order.outAmount, decimals) : rawToDecimal(sellRaw.toString(), decimals)
    return c.json({
      amountUsd: usd,
      coingeckoPriceUsd: market.priceUsd,
      diffPct: check.diffPct,
      feePct: typeof order.feeBps === 'number' ? order.feeBps / 100 : null,
      jupiterPriceUsd: usd / tokens,
      mint,
      payAmount: side === 'buy' ? rawToDecimal(usdcRaw.toString(), 6) : tokenText,
      priorityFeeSol: null,
      quoteAsset: 'usdc',
      quoteExpiresAt: now + QUOTE_LIFETIME_MS,
      receiveAmount: side === 'buy' ? tokenText : rawToDecimal(order.outAmount, 6),
      requestId,
      router: order.router ?? null,
      sellAmount: side === 'sell' ? tokenText : null,
      side,
      transaction: '',
    } satisfies SwapOrder)
  } catch (error) {
    if (error instanceof JupiterError && error.status === 503) return fail(c, 503, 'swaps_off', error.message)
    console.error('practice order failed', error)
    return upstreamDown(c)
  }
})

/** Fill a practice quote into the book at exactly the quoted amounts. */
practice.post('/practice/fill', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  const body = (await c.req.json().catch(() => null)) as { requestId?: unknown } | null
  const id = typeof body?.requestId === 'string' ? body.requestId : ''
  const quote = pending.get(id)
  if (!quote || quote.wallet !== wallet) return fail(c, 404, 'quote_gone', 'This quote is gone. Get a new one.')
  if (quote.expires < Date.now()) {
    pending.delete(id)
    return fail(c, 410, 'quote_expired', 'The price is old. Get a fresh quote.')
  }
  pending.delete(id)
  const fill = { at: Date.now(), mint: quote.mint, symbol: quote.symbol, tokens: quote.tokens, usd: quote.usd }
  const next = quote.side === 'buy' ? applyBuy(bookOf(wallet), fill) : applySell(bookOf(wallet), fill)
  if (!next) return fail(c, 409, 'book_changed', 'Your practice book changed. Get a new quote.')
  saveBook(wallet, next)
  return c.json({ book: await respond(next), status: 'success' } satisfies PracticeFillResult)
})
