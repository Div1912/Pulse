import type { Book, PerpShadowRecord, Side } from '../rules/perp-shadow'
import { MAKER_WINDOW_MS } from '../rules/perp-shadow'
import { bookNow, fillOf, markNow, perpMarket, printsBetween, type PerpMarket } from './phoenix'
import { allPerpShadows, savePerpShadow } from './perp-shadow-store'

/**
 * Records what Perps Shadow Trade needs around a real perp market order: the arrival book when the order is built,
 * the book 30 s later, the mark 1 and 5 min later (timers, so the times are exact), then trade prints for the
 * 30-second window and the wallet's own fill from Phoenix's history. A capture that is never submitted is dropped.
 */
interface Capture {
  wallet: string
  market: PerpMarket
  kind: 'open' | 'close'
  side: Side
  size: number
  arrival: Book
  later?: Book | 'missing'
  mark1m?: number | 'missing'
  mark5m?: number | 'missing'
  committedId?: string
}

const captures = new Map<string, Capture>()
const timers = new Map<string, ReturnType<typeof setTimeout>[]>()
const CAPTURE_TTL_MS = 10 * 60_000

function update(requestId: string, patch: Partial<Capture>) {
  const c = captures.get(requestId)
  if (!c) return
  Object.assign(c, patch)
  if (c.committedId) {
    const r = allPerpShadows().find((x) => x.id === c.committedId)
    if (r) {
      if (patch.later !== undefined) r.later = patch.later
      if (patch.mark1m !== undefined) r.mark1m = patch.mark1m
      if (patch.mark5m !== undefined) r.mark5m = patch.mark5m
      savePerpShadow(r)
    }
  }
}

const later = (fn: () => Promise<void>, ms: number) =>
  setTimeout(() => {
    fn().catch((error: unknown) => console.error('perp shadow capture failed', String(error)))
  }, ms)

/** Called when a market order is built. Returns false when the arrival book could not be read (no shadow then). */
export async function beginCapture(
  requestId: string,
  init: Omit<Capture, 'arrival' | 'later' | 'mark1m' | 'mark5m' | 'committedId'>,
): Promise<boolean> {
  const arrival = await bookNow(init.market).catch(() => null)
  if (!arrival) return false
  captures.set(requestId, { ...init, arrival })
  const sym = init.market.symbol
  timers.set(requestId, [
    later(async () => {
      update(requestId, { later: (await bookNow(init.market).catch(() => null)) ?? 'missing' })
    }, MAKER_WINDOW_MS),
    later(async () => {
      update(requestId, { mark1m: (await markNow(sym).catch(() => null)) ?? 'missing' })
    }, 60_000),
    later(async () => {
      update(requestId, { mark5m: (await markNow(sym).catch(() => null)) ?? 'missing' })
    }, 5 * 60_000),
    setTimeout(() => {
      const c = captures.get(requestId)
      if (c && !c.committedId) {
        for (const t of timers.get(requestId) ?? []) clearTimeout(t)
        timers.delete(requestId)
      }
      captures.delete(requestId)
    }, CAPTURE_TTL_MS),
  ])
  return true
}

/** Called once the chain confirms the order: the capture becomes a stored record. */
export function commitCapture(requestId: string, signature: string) {
  const c = captures.get(requestId)
  if (!c) return
  const record: PerpShadowRecord = {
    arrival: c.arrival,
    fees: { maker: c.market.makerFee, taker: c.market.takerFee },
    id: requestId,
    kind: c.kind,
    later: c.later,
    mark1m: c.mark1m,
    mark5m: c.mark5m,
    side: c.side,
    signature,
    size: c.size,
    symbol: c.market.symbol,
    wallet: c.wallet,
  }
  c.committedId = requestId
  savePerpShadow(record)
}

const RECONCILE_FOR_MS = 5 * 60_000
const OVERDUE_MS = 2 * 60_000
let running = false

async function step(r: PerpShadowRecord, now: number) {
  const age = now - r.arrival.at
  let changed = false
  if (r.prints === undefined && age >= MAKER_WINDOW_MS + 5_000) {
    try {
      const p = await printsBetween(r.symbol, r.arrival.at, r.arrival.at + MAKER_WINDOW_MS)
      r.prints = { complete: p.complete, list: p.prints }
    } catch {
      if (age > MAKER_WINDOW_MS + OVERDUE_MS) r.prints = 'missing'
    }
    changed = true
  }
  if (r.actual === undefined) {
    const market = await perpMarket(r.symbol).catch(() => null)
    const fill = market ? await fillOf(r.wallet, market, r.signature).catch(() => null) : null
    if (fill) {
      r.actual = {
        avgPrice: fill.avgPrice,
        feeUsd: fill.feeUsd ?? fill.size * fill.avgPrice * r.fees.taker,
        size: fill.size,
        verified: true,
      }
      changed = true
    } else if (age > RECONCILE_FOR_MS) {
      r.actual = 'missing'
      changed = true
    }
  }
  // Timers that never fired (a server restart) leave their step missing once it is overdue.
  if (r.later === undefined && age > MAKER_WINDOW_MS + OVERDUE_MS) ((r.later = 'missing'), (changed = true))
  if (r.mark1m === undefined && age > 60_000 + OVERDUE_MS) ((r.mark1m = 'missing'), (changed = true))
  if (r.mark5m === undefined && age > 5 * 60_000 + OVERDUE_MS) ((r.mark5m = 'missing'), (changed = true))
  if (changed) savePerpShadow(r)
}

const open = (r: PerpShadowRecord) =>
  r.actual === undefined ||
  r.prints === undefined ||
  r.later === undefined ||
  r.mark1m === undefined ||
  r.mark5m === undefined

/** Every 10 s, fetch the prints and fills that have come due. */
export function startPerpShadowEngine() {
  setInterval(() => {
    if (running) return
    running = true
    void (async () => {
      const now = Date.now()
      for (const r of allPerpShadows()) {
        if (!open(r)) continue
        try {
          await step(r, now)
        } catch (error) {
          console.error('perp shadow step failed', String(error))
        }
      }
    })().finally(() => {
      running = false
    })
  }, 10_000).unref()
}
