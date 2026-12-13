import { serve } from '@hono/node-server'
import { Hono } from 'hono'

import { env } from './env'
import { market } from './routes/market'
import { tokens } from './routes/tokens'

const app = new Hono()

app.get('/health', (c) => c.json({ ok: true }))
app.get('/time', (c) => c.json({ now: Date.now() }))
app.route('/', market)
app.route('/', tokens)

serve({ fetch: app.fetch, port: env.port }, (info) => console.log(`Pulse server on :${info.port}`))
