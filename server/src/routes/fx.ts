import { Hono } from 'hono'

import type { FxResponse } from '../api-types'
import { fail, upstreamDown } from '../http'
import { inrPerUsdc } from '../services/coingecko/rest'

export const fx = new Hono()

fx.get('/fx', async (c) => {
  try {
    const res = await inrPerUsdc()
    const rate = res.value['usd-coin']?.inr
    if (typeof rate !== 'number' || !(rate > 0))
      return fail(c, 502, 'no_rate', 'No exchange rate is available right now.')
    return c.json({ inrPerUsd: rate, updatedAt: new Date(res.at).toISOString() } satisfies FxResponse)
  } catch (error) {
    console.error('fx failed', error)
    return upstreamDown(c)
  }
})
