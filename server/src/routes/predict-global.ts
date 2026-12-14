import { Hono } from 'hono'

import type { GlobalEvent, GlobalEventsResponse, GlobalFilter } from '../api-types'
import { fail } from '../http'
import {
  getGlobalEvent,
  listGlobalEvents,
  PredictionError,
  searchGlobalEvents,
} from '../services/prediction/jupiter-prediction'

export const predictGlobal = new Hono()

/** Categories the hub shows; anything else is refused rather than forwarded. */
export const GLOBAL_CATEGORIES = ['crypto', 'sports', 'politics', 'esports', 'culture', 'economics', 'tech'] as const
const FILTERS: GlobalFilter[] = ['trending', 'live', 'new']

const problem = (c: Parameters<typeof fail>[0], error: unknown) => {
  if (error instanceof PredictionError) {
    const status = error.status === 451 || error.status === 503 ? error.status : 502
    return fail(c, status, error.code, error.message)
  }
  console.error('predict global', error)
  return fail(c, 502, 'upstream', 'Prediction markets are not reachable right now.')
}

/** Only markets someone can still act on, most-traded first. */
const tidy = (events: GlobalEvent[]) =>
  events.filter((e) => e.markets.length > 0).sort((a, b) => (b.volumeUsd ?? 0) - (a.volumeUsd ?? 0))

predictGlobal.get('/predict/global/events', async (c) => {
  const q = c.req.query('q')?.trim() ?? ''
  const category = c.req.query('category')?.toLowerCase()
  const filter = c.req.query('filter') as GlobalFilter | undefined
  if (category && !(GLOBAL_CATEGORIES as readonly string[]).includes(category)) {
    return fail(c, 400, 'bad_category', 'Unknown category.')
  }
  if (filter && !FILTERS.includes(filter)) return fail(c, 400, 'bad_filter', 'Unknown filter.')
  if (q.length > 80) return fail(c, 400, 'bad_query', 'Search is too long.')
  try {
    const events =
      q.length >= 2 ? await searchGlobalEvents(q) : await listGlobalEvents({ category, filter: filter ?? 'trending' })
    const body: GlobalEventsResponse = { events: tidy(events), updatedAt: Date.now() }
    return c.json(body)
  } catch (error) {
    return problem(c, error)
  }
})

predictGlobal.get('/predict/global/events/:id', async (c) => {
  const id = c.req.param('id')
  if (!/^[A-Za-z0-9._:-]{1,120}$/.test(id)) return fail(c, 400, 'bad_id', 'Unknown event.')
  try {
    const event = await getGlobalEvent(id)
    if (!event) return fail(c, 404, 'not_found', 'This event was not found.')
    return c.json({ event, updatedAt: Date.now() })
  } catch (error) {
    return problem(c, error)
  }
})
