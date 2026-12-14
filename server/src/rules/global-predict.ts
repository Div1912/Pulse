import type { GlobalEvent, GlobalMarket } from '../api-types'

/**
 * Jupiter's prediction prices are documented as micro-USD (850000 = $0.85) but some examples print cents. One contract
 * pays $1, so a real price is always between 0 and 1 dollar: read whichever unit gives that, never guess outside it.
 */
export function toDollars(raw: unknown): number | null {
  const n = typeof raw === 'string' ? Number(raw) : typeof raw === 'number' ? raw : NaN
  if (!Number.isFinite(n) || n < 0) return null
  let dollars: number
  if (n <= 1) dollars = n
  else if (n <= 100) dollars = n / 100
  else if (n <= 1_000_000) dollars = n / 1_000_000
  else return null
  return Math.round(dollars * 10_000) / 10_000
}

const num = (raw: unknown): number | null => {
  const n = typeof raw === 'string' ? Number(raw) : typeof raw === 'number' ? raw : NaN
  return Number.isFinite(n) ? n : null
}

const str = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() !== '' ? raw : null)

/** Seconds, milliseconds or an ISO string → milliseconds. */
export function toMs(raw: unknown): number | null {
  if (typeof raw === 'string' && raw !== '' && Number.isNaN(Number(raw))) {
    const t = Date.parse(raw)
    return Number.isNaN(t) ? null : t
  }
  const n = num(raw)
  if (n === null || n <= 0) return null
  return n < 1e12 ? n * 1000 : n
}

/** Volume is in micro-USD, like prices (a live event showed 830,200,000,000 = $830.2K, not $830B). */
const toVolume = (raw: unknown): number | null => {
  const n = num(raw)
  if (n === null || n < 0) return null
  return Math.round(n / 10_000) / 100
}

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' ? (v as Raw) : {})

export function normaliseMarket(input: unknown): GlobalMarket | null {
  const m = obj(input)
  const meta = obj(m.metadata)
  const pricing = obj(m.pricing)
  const id = str(m.marketId)
  if (!id) return null
  const status = str(m.status) ?? str(meta.status)
  const result = str(m.result)
  const rules = [str(meta.rulesPrimary), str(meta.rulesSecondary)].filter(Boolean).join('\n\n')
  return {
    closeTime: toMs(m.closeTime ?? meta.closeTime),
    id,
    imageUrl: str(m.imageUrl),
    noBuy: toDollars(pricing.buyNoPriceUsd),
    noSell: toDollars(pricing.sellNoPriceUsd),
    resolveAt: toMs(m.resolveAt),
    result: result === 'yes' || result === 'no' ? result : null,
    rules: rules === '' ? null : rules,
    status: status === 'closed' || status === 'cancelled' ? status : 'open',
    title: str(meta.title) ?? str(m.title) ?? 'Market',
    volumeUsd: toVolume(pricing.volume ?? m.volumeUsd),
    yesBuy: toDollars(pricing.buyYesPriceUsd),
    yesSell: toDollars(pricing.sellYesPriceUsd),
  }
}

export function normaliseEvent(input: unknown): GlobalEvent | null {
  const e = obj(input)
  const meta = obj(e.metadata)
  const id = str(e.eventId) ?? str(meta.eventId)
  const title = str(meta.title) ?? str(e.title)
  if (!id || !title) return null
  const markets = (Array.isArray(e.markets) ? e.markets : [])
    .map(normaliseMarket)
    .filter((m): m is GlobalMarket => m !== null)
  return {
    category: str(e.category),
    closeTime: toMs(meta.closeTime ?? e.closeTime),
    id,
    imageUrl: str(meta.imageUrl) ?? str(e.imageUrl),
    isLive: e.isLive === true || meta.isLive === true,
    markets,
    rulesUrl: str(e.rulesPdf),
    subcategory: str(e.subcategory),
    subtitle: str(meta.subtitle),
    title,
    volumeUsd: toVolume(e.volumeUsd),
  }
}

/** The list endpoint wraps events in `data` (docs) or `events` (examples); accept both. */
export function normaliseEvents(body: unknown): GlobalEvent[] {
  const b = obj(body)
  const list = Array.isArray(body) ? body : Array.isArray(b.data) ? b.data : Array.isArray(b.events) ? b.events : []
  return list.map(normaliseEvent).filter((e): e is GlobalEvent => e !== null)
}
