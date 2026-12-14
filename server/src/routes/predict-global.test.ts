import { describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  class PredictionError extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
      message: string,
    ) {
      super(message)
    }
  }
  const events = [
    { id: 'A', markets: [{ id: 'm' }], volumeUsd: 10 },
    { id: 'B', markets: [], volumeUsd: 999 },
    { id: 'C', markets: [{ id: 'm' }], volumeUsd: 50 },
  ]
  return { events, PredictionError }
})

vi.mock('../services/prediction/jupiter-prediction', () => ({
  getGlobalEvent: async (id: string) => (id === 'A' ? h.events[0] : null),
  listGlobalEvents: async (input: { category?: string }) => {
    if (input.category === 'tech') {
      throw new h.PredictionError(451, 'unsupported_region', 'Prediction trading is not available in your region.')
    }
    return h.events
  },
  PredictionError: h.PredictionError,
  searchGlobalEvents: async () => [h.events[2]],
}))

const { predictGlobal } = await import('./predict-global')
const get = (path: string) => predictGlobal.request(path)

describe('global prediction routes', () => {
  it('lists events with markets, most traded first', async () => {
    const body = await (await get('/predict/global/events')).json()
    expect(body.events.map((e: { id: string }) => e.id)).toEqual(['C', 'A'])
  })
  it('searches with q', async () => {
    const body = await (await get('/predict/global/events?q=btc')).json()
    expect(body.events.map((e: { id: string }) => e.id)).toEqual(['C'])
  })
  it('refuses unknown categories and filters', async () => {
    expect((await get('/predict/global/events?category=casino')).status).toBe(400)
    expect((await get('/predict/global/events?filter=hot')).status).toBe(400)
  })
  it('passes a region block through as 451', async () => {
    expect((await get('/predict/global/events?category=tech')).status).toBe(451)
  })
  it('returns one event or 404', async () => {
    expect((await get('/predict/global/events/A')).status).toBe(200)
    expect((await get('/predict/global/events/Z')).status).toBe(404)
    expect((await get('/predict/global/events/bad%20id')).status).toBe(400)
  })
})
