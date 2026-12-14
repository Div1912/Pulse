import { useStore } from '@nanostores/react'
import { atom } from 'nanostores'
import { useEffect } from 'react'
import { AppState } from 'react-native'

/**
 * Live Phoenix market data over Phoenix's public WebSocket (no key, no account). One shared socket for the whole app:
 * opens while a perps screen is on, closes when none is, reconnects with backoff, and pauses in the background.
 * REST stays the source of truth for orders; this only makes prices move in real time.
 */
const URL = 'wss://perp-api.phoenix.trade/v1/ws'

export type LiveMark = { mark: number; prevDay: number | null; at: number }

/** Latest mark per symbol (lower case). */
export const $liveMarks = atom<Record<string, LiveMark>>({})
export const $liveStatus = atom<'off' | 'connecting' | 'live'>('off')

let socket: WebSocket | null = null
let users = 0
let retry = 0
let timer: ReturnType<typeof setTimeout> | null = null
let pending: Record<string, LiveMark> = {}
let flush: ReturnType<typeof setTimeout> | null = null

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Reads a marketStatsV2 message into marks. Exported for tests. */
export function readStats(raw: unknown): Record<string, LiveMark> {
  const msg = raw as { channel?: unknown; stats?: unknown }
  if (msg?.channel !== 'marketStatsV2' || !Array.isArray(msg.stats)) return {}
  const out: Record<string, LiveMark> = {}
  const at = Date.now()
  for (const s of msg.stats as Record<string, unknown>[]) {
    const symbol = typeof s?.symbol === 'string' ? s.symbol.toLowerCase() : null
    const mark = num(s?.markPrice)
    if (symbol && mark !== null) out[symbol] = { at, mark, prevDay: num(s.prevDayMarkPrice) }
  }
  return out
}

function open() {
  if (socket || users === 0 || AppState.currentState !== 'active') return
  $liveStatus.set('connecting')
  const ws = new WebSocket(URL)
  socket = ws
  ws.onopen = () => {
    retry = 0
    $liveStatus.set('live')
    ws.send(JSON.stringify({ subscription: { channel: 'marketStatsV2' }, type: 'subscribe' }))
  }
  ws.onmessage = (event) => {
    let parsed: unknown
    try {
      parsed = JSON.parse(String(event.data))
    } catch {
      return
    }
    const marks = readStats(parsed)
    if (Object.keys(marks).length === 0) return
    // Batch bursts into one store update every 250 ms, so lists do not re-render on every tick.
    pending = { ...pending, ...marks }
    flush ??= setTimeout(() => {
      $liveMarks.set({ ...$liveMarks.get(), ...pending })
      pending = {}
      flush = null
    }, 250)
  }
  ws.onclose = () => {
    if (socket === ws) socket = null
    $liveStatus.set('off')
    if (users > 0) {
      const wait = Math.min(30_000, 1000 * 2 ** retry++)
      timer = setTimeout(open, wait)
    }
  }
  ws.onerror = () => ws.close()
}

function close() {
  if (timer) clearTimeout(timer)
  timer = null
  socket?.close()
  socket = null
}

AppState.addEventListener('change', (state) => (state === 'active' ? open() : close()))

/** Keeps the live socket open while the calling screen is mounted. Returns the live marks. */
export function usePhoenixLive() {
  useEffect(() => {
    users += 1
    open()
    return () => {
      users -= 1
      if (users === 0) close()
    }
  }, [])
  return useStore($liveMarks)
}

/**
 * Live mark for a symbol, trusted only when it is within 20% of the REST mark (guards against a unit mismatch or a bad
 * tick). Falls back to the REST value.
 */
export function liveMark(marks: Record<string, LiveMark>, symbol: string, restMark: number) {
  const live = marks[symbol.toLowerCase()]
  if (!live || !(restMark > 0)) return { change24h: null, mark: restMark }
  if (Math.abs(live.mark - restMark) / restMark > 0.2) return { change24h: null, mark: restMark }
  const change24h = live.prevDay ? ((live.mark - live.prevDay) / live.prevDay) * 100 : null
  return { change24h, mark: live.mark }
}
