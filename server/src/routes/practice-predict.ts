import { randomUUID } from 'node:crypto'
import { Hono } from 'hono'

import type { GlobalEvent, GlobalMarket, PracticePredictResponse } from '../api-types'
import { fail } from '../http'
import type { PracticeBook } from '../rules/practice'
import {
  buyPrediction,
  sellPrediction,
  settlePredictions,
  type MarketOutcome,
  type PredictSide,
} from '../rules/practice-predict'
import { getGlobalEvent, PredictionError } from '../services/prediction/jupiter-prediction'
import { bookOf, saveBook } from '../services/practice-store'
import { walletFromRequest } from './auth'

export const practicePredict = new Hono()

/** Live state of every market the book holds, one event fetch each (cached upstream for 10 s). */
async function liveMarkets(book: PracticeBook): Promise<Map<string, GlobalMarket>> {
  const ids = [...new Set((book.predictions ?? []).map((p) => p.eventId))]
  const events = await Promise.all(ids.map((id) => getGlobalEvent(id).catch(() => null)))
  const markets = new Map<string, GlobalMarket>()
  for (const e of events) for (const m of e?.markets ?? []) markets.set(m.id, m)
  return markets
}

/** Settles finished markets into the book (saved), then values what is still open at live sell prices. */
async function view(wallet: string): Promise<PracticePredictResponse> {
  const before = bookOf(wallet)
  const markets = await liveMarkets(before)
  const outcomes = new Map<string, MarketOutcome>()
  for (const [id, m] of markets) outcomes.set(id, { result: m.result, status: m.status })
  const book = settlePredictions(before, outcomes, Date.now())
  if (book !== before) saveBook(wallet, book)
  return {
    cashUsd: Math.round(book.cashUsd * 100) / 100,
    closes: [...(book.predictionCloses ?? [])].reverse().slice(0, 20),
    positions: (book.predictions ?? []).map((p) => {
      const m = markets.get(p.marketId)
      const mark = m ? (p.side === 'yes' ? m.yesSell : m.noSell) : null
      const value = mark === null ? null : Math.round(p.contracts * mark * 100) / 100
      return {
        ...p,
        closeTime: m?.closeTime ?? null,
        markPrice: mark,
        maxPayoutUsd: Math.round(p.contracts * 100) / 100,
        pnlUsd: value === null ? null : Math.round((value - p.costUsd) * 100) / 100,
        status: m?.status ?? 'open',
        valueUsd: value,
      }
    }),
  }
}

const findMarket = (event: GlobalEvent, marketId: string) => event.markets.find((m) => m.id === marketId) ?? null

const upstream = (c: Parameters<typeof fail>[0], error: unknown) => {
  if (error instanceof PredictionError && (error.status === 451 || error.status === 503)) {
    return fail(c, error.status, error.code, error.message)
  }
  console.error('practice predict', error)
  return fail(c, 502, 'upstream', 'Prediction markets are not reachable right now.')
}

practicePredict.get('/practice/predict', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  try {
    return c.json(await view(wallet))
  } catch (error) {
    return upstream(c, error)
  }
})

/** Buy practice YES or NO contracts at the live buy price the server reads now (never a price from the phone). */
practicePredict.post('/practice/predict/buy', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const side = body?.side
  if (typeof body?.eventId !== 'string' || typeof body.marketId !== 'string' || (side !== 'yes' && side !== 'no')) {
    return fail(c, 400, 'bad_request', 'Choose an outcome and YES or NO.')
  }
  const amountUsd = typeof body.amountUsd === 'number' ? body.amountUsd : Number.NaN
  try {
    const event = await getGlobalEvent(body.eventId)
    const market = event ? findMarket(event, body.marketId) : null
    if (!event || !market) return fail(c, 404, 'no_market', 'This market was not found.')
    if (market.status !== 'open' || (market.closeTime !== null && market.closeTime <= Date.now())) {
      return fail(c, 409, 'market_closed', 'This market is closed for trading.')
    }
    const result = buyPrediction(bookOf(wallet), {
      amountUsd,
      eventId: event.id,
      eventTitle: event.title,
      id: randomUUID(),
      marketId: market.id,
      marketTitle: market.title,
      openedAt: Date.now(),
      price: side === 'yes' ? market.yesBuy : market.noBuy,
      side: side as PredictSide,
    })
    if (!result.ok) return fail(c, result.code === 'low_cash' ? 409 : 422, result.code, result.message)
    saveBook(wallet, result.book)
    return c.json(await view(wallet))
  } catch (error) {
    return upstream(c, error)
  }
})

/** Early cash-out at the live sell price. */
practicePredict.post('/practice/predict/sell', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Practice mode.')
  const body = (await c.req.json().catch(() => null)) as { id?: unknown } | null
  if (typeof body?.id !== 'string') return fail(c, 400, 'bad_request', 'Choose a position.')
  try {
    const book = bookOf(wallet)
    const p = (book.predictions ?? []).find((x) => x.id === body.id)
    if (!p) return fail(c, 404, 'no_position', 'That practice position is already closed.')
    const event = await getGlobalEvent(p.eventId)
    const market = event ? findMarket(event, p.marketId) : null
    if (market && market.status !== 'open') {
      return fail(c, 409, 'market_closed', 'Trading has closed. It pays out when the result is in.')
    }
    const price = market ? (p.side === 'yes' ? market.yesSell : market.noSell) : null
    const result = sellPrediction(book, p.id, price, Date.now())
    if (!result.ok) return fail(c, 409, result.code, result.message)
    saveBook(wallet, result.book)
    return c.json(await view(wallet))
  } catch (error) {
    return upstream(c, error)
  }
})
