import { Hono } from 'hono'

import type { PredictCall, PredictCandles, PredictLeaderboard, PredictMe, PredictState, PredictTf } from '../api-types'
import { fail, upstreamDown } from '../http'
import {
  accuracyOf,
  canCall,
  istWeekEnd,
  istWeekStart,
  lockAt,
  nextCandleOpen,
  streakOf,
  TIMEFRAMES,
  toTimeframe,
  weeklyBoard,
  weeklyStanding,
} from '../rules/predict'
import { bestPool, liveCandles, predictMarket } from '../services/predict-market'
import { addCall, allCalls, callsOf, findCall, type StoredCall } from '../services/predict-store'
import { findUser, isSeekerUser } from '../services/user-store'
import { walletFromRequest } from './auth'

const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

const toCall = (c: StoredCall): PredictCall => ({
  candleOpen: c.candleOpen,
  direction: c.direction,
  id: c.id,
  mint: c.mint,
  note: c.note,
  outcome: c.outcome,
  points: c.points,
  symbol: c.symbol,
  tf: c.tf,
})

const parseTf = (value: unknown): PredictTf | null => {
  const n = Number(value)
  return (TIMEFRAMES as number[]).includes(n) ? (n as PredictTf) : null
}

export const predict = new Hono()

predict.get('/predict/state', async (c) => {
  const mint = c.req.query('mint') ?? ''
  const tf = parseTf(c.req.query('tf') ?? 5)
  if (!MINT.test(mint) || tf === null) return fail(c, 400, 'bad_request', 'Choose a token and 1, 5 or 10 minutes.')

  try {
    const market = await predictMarket(mint)
    if (!market) return fail(c, 404, 'not_found', 'No market found for this token.')
    const now = Date.now()
    const candleOpen = nextCandleOpen(now, tf)
    const user = await walletFromRequest(c.req.header('authorization'))
    const mine = user ? findCall(user, mint, tf, candleOpen) : null

    return c.json({
      buyersPct: market.buyersPct,
      candleOpen,
      eligible: market.eligible,
      lockAt: lockAt(candleOpen),
      myCall: mine ? toCall(mine) : null,
      reason: market.reason,
      serverNow: now,
      symbol: market.symbol,
      tf,
    } satisfies PredictState)
  } catch (error) {
    console.error('predict state failed', error)
    return upstreamDown(c)
  }
})

predict.get('/predict/candles', async (c) => {
  const mint = c.req.query('mint') ?? ''
  const tf = parseTf(c.req.query('tf') ?? 5)
  if (!MINT.test(mint) || tf === null) return fail(c, 400, 'bad_request', 'Choose a token and 1, 5 or 10 minutes.')
  try {
    const pool = await bestPool(mint)
    if (!pool) return fail(c, 404, 'not_found', 'No market found for this token.')
    const live = await liveCandles(pool, tf)
    // CoinGecko returns newest first.
    const candles = toTimeframe(live.candles, tf).slice(-40)
    return c.json({
      candles,
      live: live.live,
      tf,
      updatedAt: new Date(live.at).toISOString(),
    } satisfies PredictCandles)
  } catch (error) {
    console.error('predict candles failed', error)
    return upstreamDown(c)
  }
})

predict.post('/predict', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to make a call.')
  const body = (await c.req.json().catch(() => null)) as {
    candleOpen?: unknown
    direction?: unknown
    mint?: unknown
    tf?: unknown
  } | null
  const mint = typeof body?.mint === 'string' ? body.mint : ''
  const tf = parseTf(body?.tf)
  const direction = body?.direction === 'up' || body?.direction === 'down' ? body.direction : null
  if (!MINT.test(mint) || tf === null || direction === null || typeof body?.candleOpen !== 'number') {
    return fail(c, 400, 'bad_request', 'That call is not valid.')
  }

  try {
    const now = Date.now()
    const candleOpen = nextCandleOpen(now, tf)
    // The server decides which candle this is; a stale screen is told to refresh.
    if (body.candleOpen !== candleOpen) {
      return fail(c, 409, 'stale', 'That candle has already started. Call the next one.')
    }
    if (!canCall(now, candleOpen)) {
      return fail(c, 409, 'locked', 'Calls for this candle are closed. Call the next one.')
    }
    if (findCall(user, mint, tf, candleOpen)) {
      return fail(c, 409, 'duplicate', 'You already made a call for this candle.')
    }
    const market = await predictMarket(mint)
    if (!market) return fail(c, 404, 'not_found', 'No market found for this token.')
    if (!market.eligible) return fail(c, 422, 'ineligible', market.reason ?? 'This token is not open for calls.')

    const stored = addCall({ candleOpen, direction, mint, pool: market.pool, symbol: market.symbol, tf, user })
    return c.json({ call: toCall(stored) })
  } catch (error) {
    console.error('predict failed', error)
    return upstreamDown(c)
  }
})

predict.get('/predict/me', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  if (!user) return fail(c, 401, 'unauthorized', 'Please sign in to see your calls.')
  const mine = callsOf(user)
  const settled = mine.filter((m) => m.outcome !== 'pending')
  const weekStart = istWeekStart(Date.now())
  const week = weeklyStanding(allCalls(), user, weekStart)
  const isSeeker = isSeekerUser(user)
  const seeker = weeklyStanding(
    allCalls().filter((call) => isSeekerUser(call.user)),
    user,
    weekStart,
  )
  return c.json({
    accuracy: accuracyOf(settled),
    points: settled.reduce((sum, m) => sum + m.points, 0),
    recent: [...mine]
      .sort((a, b) => b.candleOpen - a.candleOpen)
      .slice(0, 10)
      .map(toCall),
    streak: streakOf(settled),
    isSeeker,
    seekerPlayers: seeker.players,
    seekerRank: isSeeker ? seeker.rank : null,
    weekPlayers: week.players,
    weekPoints: week.points,
    weekRank: week.rank,
  } satisfies PredictMe)
})

const BOARD_SIZE = 50

/**
 * Weekly top 50 (plan §04 #7 "a weekly Seeker rank"): Seeker owners by default, `?scope=all` for everyone. Public; a
 * signed-in user also gets their own entry when it is outside the top 50.
 */
predict.get('/predict/leaderboard', async (c) => {
  const user = await walletFromRequest(c.req.header('authorization'))
  const scope = c.req.query('scope') === 'all' ? 'all' : 'seeker'
  const weekStart = istWeekStart(Date.now())
  const calls = scope === 'seeker' ? allCalls().filter((call) => isSeekerUser(call.user)) : allCalls()
  const board = weeklyBoard(calls, weekStart)
  const toEntry = (r: (typeof board)[number]) => ({
    accuracyPct: r.accuracyPct,
    calls: r.calls,
    label: findUser(r.user)?.skrName ?? null,
    points: r.points,
    rank: r.rank,
    wallet: r.user,
  })
  const mine = user ? board.find((r) => r.user === user) : undefined
  return c.json({
    entries: board.slice(0, BOARD_SIZE).map(toEntry),
    me: mine ? toEntry(mine) : null,
    players: board.length,
    scope,
    weekEnd: istWeekEnd(Date.now()),
    weekStart,
  } satisfies PredictLeaderboard)
})
