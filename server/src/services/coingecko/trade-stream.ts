/**
 * CoinGecko WebSocket (beta), channel OnchainTrade (G2): every trade on the pools traders hold and on the pools smart
 * wallets trade (plan §06 "dumps, whale buys"). Used for whale-sell and whale-buy alerts on held tokens and for
 * followed-wallet buys the moment they land. The 60 s polls stay as the backup. Paid plan only.
 */
const URL_BASE = 'wss://stream.coingecko.com/v1'
const CHANNEL = 'OnchainTrade'
/** Pools per channel per socket (CoinGecko's limit for on-chain channels). */
export const MAX_POOLS = 100

export interface LiveTrade {
  pool: string
  tx: string
  wallet: string | null
  kind: 'buy' | 'sell'
  volumeUsd: number
  priceUsd: number | null
  /** ms epoch */
  at: number
}

const identifier = JSON.stringify({ channel: CHANNEL })

export const subscribeTradeMessage = () => JSON.stringify({ command: 'subscribe', identifier })

export const setTradePoolsMessage = (pools: string[], action: 'set_pools' | 'unset_pools' = 'set_pools') =>
  JSON.stringify({
    command: 'message',
    data: JSON.stringify({ action, 'network_id:pool_addresses': pools.map((p) => `solana:${p}`) }),
    identifier,
  })

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** A G2 trade on a Solana pool, or null for anything else (welcome, confirmations, pings, missing fields). */
export function parseTrade(raw: string): LiveTrade | null {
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
  if (body.c !== 'G2' || body.n !== 'solana' || typeof body.pa !== 'string') return null
  if (body.ty !== 'b' && body.ty !== 's') return null
  const volumeUsd = num(body.vo)
  if (volumeUsd === null || volumeUsd <= 0) return null
  const t = num(body.t)
  return {
    at: t ?? Date.now(),
    kind: body.ty === 'b' ? 'buy' : 'sell',
    pool: body.pa,
    priceUsd: num(body.pu),
    tx: typeof body.tx === 'string' ? body.tx : '',
    volumeUsd,
    wallet: typeof body.txf === 'string' ? body.txf : null,
  }
}

export class TradeStream {
  private socket: WebSocket | null = null
  private wanted = new Set<string>()
  private sent = new Set<string>()
  private ready = false
  private backoffMs = 1000
  private stopped = false

  constructor(
    private readonly apiKey: string,
    private readonly onTrade: (trade: LiveTrade) => void,
  ) {}

  start() {
    this.stopped = false
    this.connect()
  }

  stop() {
    this.stopped = true
    this.socket?.close()
  }

  /** The pools to stream (first 100 kept). Only the difference is sent. */
  setPools(pools: Iterable<string>) {
    this.wanted = new Set([...new Set(pools)].slice(0, MAX_POOLS))
    this.sync()
  }

  private connect() {
    if (this.stopped) return
    const socket = new WebSocket(`${URL_BASE}?x_cg_pro_api_key=${encodeURIComponent(this.apiKey)}`)
    this.socket = socket
    this.ready = false
    this.sent = new Set()
    socket.addEventListener('open', () => {
      this.backoffMs = 1000
      socket.send(subscribeTradeMessage())
    })
    socket.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data)
      if (!this.ready && raw.includes('confirm_subscription')) {
        this.ready = true
        this.sync()
        return
      }
      const trade = parseTrade(raw)
      if (trade) this.onTrade(trade)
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
    const add = [...this.wanted].filter((p) => !this.sent.has(p))
    const drop = [...this.sent].filter((p) => !this.wanted.has(p))
    if (drop.length) this.socket.send(setTradePoolsMessage(drop, 'unset_pools'))
    if (add.length) this.socket.send(setTradePoolsMessage(add))
    this.sent = new Set(this.wanted)
  }
}
