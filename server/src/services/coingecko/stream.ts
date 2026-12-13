/**
 * CoinGecko WebSocket (beta), channel OnchainSimpleTokenPrice (G1): live price and liquidity for the tokens traders
 * hold, so held-token alerts land within seconds instead of at the next 60 s poll (plan §06, §08). The 60 s REST poll
 * keeps running as the backup. Needs a paid plan (COINGECKO_PLAN=pro); 100 tokens per channel per socket.
 */
const URL_BASE = 'wss://stream.coingecko.com/v1'
const CHANNEL = 'OnchainSimpleTokenPrice'
export const MAX_TOKENS = 100

export interface TokenTick {
  mint: string
  priceUsd: number
  /** Liquidity of the token's most liquid pool, and that pool. */
  reserveUsd: number | null
  pool: string | null
  /** ms epoch */
  at: number
}

const identifier = JSON.stringify({ channel: CHANNEL })

export const subscribeMessage = () => JSON.stringify({ command: 'subscribe', identifier })

export const setTokensMessage = (mints: string[], action: 'set_tokens' | 'unset_tokens' = 'set_tokens') =>
  JSON.stringify({
    command: 'message',
    data: JSON.stringify({ action, 'network_id:token_addresses': mints.map((m) => `solana:${m}`) }),
    identifier,
  })

const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** A G1 update for Solana, or null for anything else (welcome, confirmations, pings, other networks). */
export function parseTick(raw: string): TokenTick | null {
  let msg: unknown
  try {
    msg = JSON.parse(raw)
  } catch {
    return null
  }
  if (!msg || typeof msg !== 'object') return null
  // Updates may come bare or wrapped in an ActionCable `message` field.
  const body = ('message' in msg && msg.message && typeof msg.message === 'object' ? msg.message : msg) as Record<
    string,
    unknown
  >
  if (body.c !== 'G1' || body.n !== 'solana' || typeof body.ta !== 'string') return null
  const price = numOrNull(body.p)
  if (price === null || price <= 0) return null
  const t = numOrNull(body.t)
  return {
    at: t !== null ? t * 1000 : Date.now(),
    mint: body.ta,
    pool: typeof body.pa === 'string' ? body.pa : null,
    priceUsd: price,
    reserveUsd: numOrNull(body.r),
  }
}

type Listener = (tick: TokenTick) => void

export class TokenStream {
  private socket: WebSocket | null = null
  private wanted = new Set<string>()
  private sent = new Set<string>()
  private ready = false
  private backoffMs = 1000
  private stopped = false

  constructor(
    private readonly apiKey: string,
    private readonly onTick: Listener,
  ) {}

  start() {
    this.stopped = false
    this.connect()
  }

  stop() {
    this.stopped = true
    this.socket?.close()
  }

  /** The tokens to stream (first 100 kept). Only the difference is sent to CoinGecko. */
  setTokens(mints: Iterable<string>) {
    this.wanted = new Set([...new Set(mints)].slice(0, MAX_TOKENS))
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
      socket.send(subscribeMessage())
    })
    socket.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : String(event.data)
      if (!this.ready && raw.includes('confirm_subscription')) {
        this.ready = true
        this.sync()
        return
      }
      const tick = parseTick(raw)
      if (tick) this.onTick(tick)
    })
    socket.addEventListener('close', () => {
      this.ready = false
      if (this.stopped) return
      // Reconnect with exponential backoff, as CoinGecko asks.
      setTimeout(() => this.connect(), this.backoffMs).unref()
      this.backoffMs = Math.min(this.backoffMs * 2, 60_000)
    })
    socket.addEventListener('error', () => {
      // `close` follows and reconnects.
    })
  }

  private sync() {
    if (!this.ready || !this.socket) return
    const add = [...this.wanted].filter((m) => !this.sent.has(m))
    const drop = [...this.sent].filter((m) => !this.wanted.has(m))
    if (drop.length) this.socket.send(setTokensMessage(drop, 'unset_tokens'))
    if (add.length) this.socket.send(setTokensMessage(add))
    this.sent = new Set(this.wanted)
  }
}
