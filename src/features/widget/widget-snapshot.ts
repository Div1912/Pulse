import { readJson, writeJson } from '@/shared/storage'

/**
 * What the home-screen widget shows (plan §05 "Widget: profit and streak"). The app writes it whenever fresh data
 * arrives; the widget only reads it, so it never calls the server and never holds the session token.
 */
export interface WidgetSnapshot {
  /** Today's move in the trader's currency, e.g. "+₹2,340", or null before the first portfolio load. */
  today: string | null
  /** true = up, false = down, null = flat or unknown. */
  up: boolean | null
  /** e.g. "+$26.40 across 4 tokens". */
  detail: string | null
  /** The biggest mover today with its exit, e.g. "$KITE +38% · TP at +50%". */
  mover: string | null
  streak: number
  alerts: number
  /** Fallback strip for the active Trade Watch session when OS Live Updates are unavailable or off. */
  watch?: { detail: string; headline: string; status: string } | null
  /** ms epoch of the data. */
  at: number
}

const KEY = 'pulse.widget'
export const WIDGET_NAME = 'PulseToday'

export const readWidgetSnapshot = () => readJson<WidgetSnapshot>(KEY) ?? null
export const writeWidgetSnapshot = (snapshot: WidgetSnapshot) => writeJson(KEY, snapshot)
