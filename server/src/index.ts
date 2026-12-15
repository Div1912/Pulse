import { serve } from '@hono/node-server'
import { Hono } from 'hono'

import { env, rpcProvider } from './env'
import { flushPersistence, startPersistence } from './persist'
import { fcmProject } from './services/fcm'
import { alerts } from './routes/alerts'
import { priceAlerts } from './routes/price-alerts'
import { settings } from './routes/settings'
import { watchlist } from './routes/watchlist'
import { auth } from './routes/auth'
import { googleAuth } from './routes/google-auth'
import { exits } from './routes/exits'
import { fx } from './routes/fx'
import { market } from './routes/market'
import { news } from './routes/news'
import { portfolio } from './routes/portfolio'
import { predict } from './routes/predict'
import { predictGlobal } from './routes/predict-global'
import { predictPulse } from './routes/predict-pulse'
import { startPulseCrank } from './services/pulse-markets/crank'
import { smart } from './routes/smart'
import { trigger } from './routes/trigger'
import { orders } from './routes/orders'
import { swap } from './routes/swap'
import { practice } from './routes/practice'
import { practicePredict } from './routes/practice-predict'
import { handles } from './routes/handles'
import { send } from './routes/send'
import { history } from './routes/history'
import { shadow } from './routes/shadow'
import { lens } from './routes/lens'
import { pulseLink } from './routes/link'
import { perps, startFundingAlerts } from './routes/perps'
import { watch } from './routes/watch'
import { startWatchEngine } from './services/watch-engine'
import { startPerpShadowEngine } from './services/perp-shadow-engine'
import { startLensWatcher } from './services/lens-watcher'
import { tokens } from './routes/tokens'
import { versusLive } from './routes/versus-live'
import { versusSandbox } from './routes/versus-sandbox'
import { sandboxConfig } from './services/versus-sandbox'
import { startAlertEngine } from './services/alert-engine'
import { startIncomingWatcher } from './services/incoming-watcher'
import { startPredictSettle } from './services/predict-settle'
import { startShadowEngine } from './services/shadow-engine'
import { creditNow, startCreditWatch } from './services/coingecko/usage'

const app = new Hono()

app.get('/health', (c) => c.json({ coingeckoCredits: creditNow(), ok: true }))
app.get('/time', (c) => c.json({ now: Date.now() }))
app.route('/', auth)
app.route('/', googleAuth)
app.route('/', market)
app.route('/', news)
app.route('/', tokens)
app.route('/', portfolio)
app.route('/', swap)
app.route('/', practice)
app.route('/', practicePredict)
app.route('/', handles)
app.route('/', send)
app.route('/', history)
app.route('/', shadow)
app.route('/', lens)
app.route('/', pulseLink)
app.route('/', perps)
app.route('/', watch)
app.route('/', smart)
app.route('/', alerts)
app.route('/', priceAlerts)
app.route('/', settings)
app.route('/', watchlist)
app.route('/', fx)
app.route('/', exits)
app.route('/', predict)
app.route('/', predictGlobal)
app.route('/', predictPulse)
app.route('/', trigger)
app.route('/', orders)
app.route('/', versusLive)

// Versus Sandbox: demo processes only. Off unless VERSUS_SANDBOX_ENABLED=true; production never sets it.
const sandbox = sandboxConfig()
if (sandbox) {
  app.route('/', versusSandbox(sandbox))
  console.log(`Versus Sandbox: ON (demo only, local VM harness at ${sandbox.url}); no mainnet route`)
}

console.log(`Storage: ${(await startPersistence()) === 'supabase' ? 'Supabase' : 'local JSON files'}`)

console.log(`Solana RPC: ${rpcProvider(env.solanaRpc)}`)

console.log(`Push: ${fcmProject() ? `Firebase (${fcmProject()})` : 'not configured (alerts land in the inbox only)'}`)

serve({ fetch: app.fetch, port: env.port }, (info) => console.log(`Pulse server on :${info.port}`))

startAlertEngine()
startIncomingWatcher()
startPredictSettle()
startShadowEngine()
startPerpShadowEngine()
startLensWatcher()
startFundingAlerts()
startWatchEngine()
startCreditWatch()
if (startPulseCrank()) console.log('Pulse markets crank: on')

// A deploy sends SIGTERM: write any change that is still waiting before the process ends.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => void flushPersistence().finally(() => process.exit(0)))
}
