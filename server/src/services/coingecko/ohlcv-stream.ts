/**
 * CoinGecko WebSocket (beta), channel OnchainOHLCV (G3): live 1- and 5-minute candles for the pools on the Predict
 * screen, so the forming candle moves within seconds (plan §07). A pool is streamed while someone is looking at it and
 * dropped after a few idle minutes. REST candles stay the history and the backup; settling a call always uses REST.
 * Needs a paid plan (COINGECKO_PLAN=pro).
 */
const URL_BASE = 'wss://stream.coingecko.com/v1'
const CHANNEL = 'OnchainOHLCV'
/** Pools x intervals streamed at once; each counts as one subscription. */
export const MAX_SUBSCRIPTIONS = 40
const IDLE_MS = 3 * 60_000
const KEEP_CANDLES = 100

export type StreamInterval = '1m' | '5m'
/** [open time in seconds, open, high, low, close, volume in USD], as the REST OHLCV list. */
export type Candle = [number, number, number, number, number, number]

const identifier = JSON.stringify({ channel: CHANNEL })

export const subscribeOhlcvMessage = () => JSON.stringify({ command: 'subscribe', identifier })

export const setPoolsMessage = (
  pools: string[],
  interval: StreamInterval,
  action: 'set_pools' | 'unset_pools' = 'set_pools',
) =>
  JSON.stringify({
    command: 'message',
    data: JSON.stringify({
      action,
      interval,
      'network_id:pool_addresses': pools.map((p) => `solana:${p}`),
      token: 'base',
    }),
    identifier,
  })

export interface CandleTick {
  pool: string
  interval: StreamInterval
  candle: Candle
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** A G3 candle for a Solana pool, or null for anything else (welcome, confirmations, pings, nulls). */
export function parseCandle(raw: string): CandleTick | null {
  let msg: unknown
  try {
    msg = JSON.parse(raw)
  } catch {
    return null
  }
  if (!msg || typeof msg !== 'object') return null
  const body = ('message' in msg && msg.message && typeof msg.message === 'object' ? msg.message : msg) as Record<
    string,
    unknown
  >
  if ((body.ch ?? body.c) !== 'G3' || body.n !== 'solana' || typeof body.pa !== 'string') return null
  if (body.i !== '1m' && body.i !== '5m') return null
  if (body.to !== undefined && body.to !== 'base') return null
  const [t, o, h, l, c] = [num(body.t), num(body.o), num(body.h), num(body.l), num(body.c)]
  if (t === null || o === null || h === null || l === null || c === null) return null
  return { candle: [t, o, h, l, c, num(body.v) ?? 0], interval: body.i, pool: body.pa }
}

/**
 * REST history with the streamed candles laid over it: a streamed candle replaces the REST one with the same open
 * time, and newer streamed candles are added. Oldest first.
 */
export function mergeCandles(rest: Candle[], live: Candle[]): Candle[] {
  const byTime = new Map<number, Candle>()
  for (const c of rest) byTime.set(c[0], c)
  for (const c of live) byTime.set(c[0], c)
  return [...byTime.values()].sort((a, b) => a[0] - b[0])
}

const keyOf = (pool: string, interval: StreamInterval) => `${pool}|${interval}`

export class OhlcvStream {
  private socket: WebSocket | null = null
  private ready = false
  private backoffMs = 1000
  private stopped = false
  /** key → last time someone asked for it (ms). */
  private wanted = new Map<string, number>()
  private sent = new Set<string>()
  private candles = new Map<string, Map<number, Candle>>()
  private sweeper: ReturnType<typeof setInterval> | null = null

  constructor(private readonly apiKey: string) {}

  start() {
    this.stopped = false
    this.connect()
    this.sweeper = setInterval(() => this.dropIdle(), 30_000)
    this.sweeper.unref()
  }

  stop() {
    this.stopped = true
    if (this.sweeper) clearInterval(this.sweeper)
    this.socket?.close()
  }

  /** Keeps the pool streaming and returns its streamed candles so far, oldest first. */
  watch(pool: string, interval: StreamInterval): Candle[] {
    const key = keyOf(pool, interval)
    const isNew = !this.wanted.has(key)
    if (isNew && this.wanted.size >= MAX_SUBSCRIPTIONS) return []
    this.wanted.set(key, Date.now())
    if (isNew) this.sync()
    return [...(this.candles.get(key)?.values() ?? [])].sort((a, b) => a[0] - b[0])
  }

  private record(tick: CandleTick) {
    const key = keyOf(tick.pool, tick.interval)
    if (!this.wanted.has(key)) return
    let list = this.candles.get(key)
    if (!list) this.candles.set(key, (list = new Map()))
    list.set(tick.candle[0], tick.candle)
    if (list.size > KEEP_CANDLES) list.delete(Math.min(...list.keys()))
  }

  private dropIdle() {
    const now = Date.now()
    let changed = false
    for (const [key, at] of this.wanted) {
      if (now - at > IDLE_MS) {
        this.wanted.delete(key)
        this.candles.delete(key)
        changed = true
      }
    }
    if (changed) this.sync()
  }

  private connect() {
    if (this.stopped) return
    const socket = new WebSocket(`${URL_BASE}?x_cg_pro_api_key=${encodeURIComponent(this.apiKey)}`)
    this.socket = socket
    this.ready = false
    this.sent = new Set()

    socket.addEventListener('open', () => {
      this.backoffMs = 1000
      socket.send(subscribeOhlcvMessage())
    })
    socket.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data)
      if (!this.ready && raw.includes('confirm_subscription')) {
        this.ready = true
        this.sync()
        return
      }
      const tick = parseCandle(raw)
      if (tick) this.record(tick)
    })
    socket.addEventListener('close', () => {
      this.ready = false
      if (this.stopped) return
      setTimeout(() => this.connect(), this.backoffMs).unref()
      this.backoffMs = Math.min(this.backoffMs * 2, 60_000)
    })
    socket.addEventListener('error', () => {
      // `close` follows and reconnects.
    })
  }

  private sync() {
    if (!this.ready || !this.socket) return
    for (const interval of ['1m', '5m'] as const) {
      const pick = (keys: Iterable<string>) =>
        [...keys].filter((k) => k.endsWith(`|${interval}`)).map((k) => k.split('|')[0] as string)
      const want = new Set(this.wanted.keys())
      const drop = pick([...this.sent].filter((k) => !want.has(k)))
      const add = pick([...want].filter((k) => !this.sent.has(k)))
      if (drop.length) this.socket.send(setPoolsMessage(drop, interval, 'unset_pools'))
      if (add.length) this.socket.send(setPoolsMessage(add, interval))
    }
    this.sent = new Set(this.wanted.keys())
  }
}

let shared: OhlcvStream | null = null

/** Starts the shared candle stream (paid plan only, and not when COINGECKO_STREAM=off). */
export function startOhlcvStream(apiKey: string) {
  if (shared) return shared
  shared = new OhlcvStream(apiKey)
  shared.start()
  return shared
}

export const ohlcvStream = () => shared
