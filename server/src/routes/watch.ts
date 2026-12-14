import { Hono } from 'hono'

import type { WatchResponse, WatchTarget } from '../api-types'
import { fail, upstreamDown } from '../http'
import { isValidWatchDuration, MAX_ACTIVE_WATCHES, WATCH_DURATIONS_MIN } from '../rules/watch'
import { listWatchCandidates, refreshWatchSession } from '../services/watch-engine'
import { startOrRenewWatch, stopWatchSessions, updateWatchSession, watchesOf } from '../services/watch-store'
import { walletFromRequest } from './auth'

export const watch = new Hono()

watch.get('/watch', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to use Trade Watch.')
  const now = Date.now()
  try {
    const existing = watchesOf(wallet, now)
    const ctx = { poolPriceMemo: new Map<string, number | null>() }
    const updated = []
    for (const s of existing) {
      if (s.status !== 'active') {
        updated.push(s)
        continue
      }
      const ev = await refreshWatchSession(wallet, s, now, ctx)
      const saved = updateWatchSession(wallet, s.id, {
        snapshot: ev.snapshot,
        status: ev.status,
        target: ev.target,
      })
      updated.push(saved ?? s)
    }
    const candidates = await listWatchCandidates(wallet, now)
    return c.json({
      active: updated.filter((s) => s.status === 'active'),
      candidates,
      durationsMin: WATCH_DURATIONS_MIN,
      maxActive: MAX_ACTIVE_WATCHES,
      recent: updated
        .filter((s) => s.status !== 'active')
        .slice(-8)
        .reverse(),
      updatedAt: now,
    } satisfies WatchResponse)
  } catch (error) {
    console.error('watch load failed', error)
    return upstreamDown(c)
  }
})

watch.post('/watch/start', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to start Trade Watch.')
  const body = (await c.req.json().catch(() => null)) as {
    durationMin?: unknown
    kind?: unknown
    target?: WatchTarget
    targetId?: unknown
  } | null
  if (!isValidWatchDuration(body?.durationMin)) {
    return fail(c, 400, 'bad_duration', 'Choose 15m, 1h, or 4h for the monitoring window.')
  }
  const now = Date.now()
  try {
    const candidates = await listWatchCandidates(wallet, now)
    const reqKind = body.target?.kind ?? body.kind
    const reqId = body.target?.targetId ?? body.targetId
    const matched = candidates.find((x) => x.target.kind === reqKind && x.target.targetId === reqId)
    if (!matched) {
      return fail(c, 404, 'not_found', 'Open position or tracked setup not found to watch.')
    }
    const currentActive = watchesOf(wallet, now).filter(
      (s) =>
        s.status === 'active' &&
        !(s.target.kind === matched.target.kind && s.target.targetId === matched.target.targetId),
    )
    if (currentActive.length >= MAX_ACTIVE_WATCHES) {
      return fail(
        c,
        409,
        'too_many_watches',
        `You can monitor up to ${MAX_ACTIVE_WATCHES} trades at once. Stop one first.`,
      )
    }
    const session = startOrRenewWatch({
      durationMin: body.durationMin,
      nowMs: now,
      snapshot: matched.snapshot,
      target: matched.target,
      wallet,
    })
    return c.json({ session })
  } catch (error) {
    console.error('watch start failed', error)
    return upstreamDown(c)
  }
})

watch.post('/watch/stop', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to manage Trade Watch.')
  const body = (await c.req.json().catch(() => null)) as { id?: unknown } | null
  const id = typeof body?.id === 'string' && body.id.length > 0 ? body.id : 'all'
  const stopped = stopWatchSessions(wallet, id)
  return c.json({ ok: true, stopped: stopped.length })
})
