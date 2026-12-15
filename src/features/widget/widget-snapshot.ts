import { readJson, writeJson } from '@/shared/storage'

export type WidgetMode = 'overview' | 'versus' | 'matrix' | 'calc'

export interface WidgetPrefs {
  calcLeverage: 1 | 2 | 3 | 5
  calcRiskUsd: 5 | 10 | 25 | 50
  calcStopPct: 2 | 5 | 10
  mode: WidgetMode
  privacy: boolean
}

export interface WidgetMover {
  changePct: number
  price: string
  symbol: string
  up: boolean
}

export interface WidgetVersusState {
  collateralUsd: number
  entryRatio: number
  longPnlUsd: number
  longSymbol: string
  shortPnlUsd: number
  shortSymbol: string
  totalPnlPct: number
  totalPnlUsd: number
  up: boolean
}

/**
 * Shared local snapshot for all Pulse Android widget modes.
 * Written by the app whenever fresh queries settle; read headless by Android without tokens or network calls.
 */
export interface WidgetSnapshot {
  alerts: number
  at: number
  detail: string | null
  holdingsCount: number
  latestAlert: string | null
  matrix: WidgetMover[]
  mover: string | null
  netWorth: string | null
  streak: number
  today: string | null
  todayPct: string | null
  up: boolean | null
  versus: WidgetVersusState | null
  watch?: { detail: string; headline: string; status: string } | null
}

const SNAPSHOT_KEY = 'pulse.widget.v2'
const PREFS_KEY = 'pulse.widget.prefs'
export const WIDGET_NAME = 'PulseToday'

export const DEFAULT_WIDGET_PREFS: WidgetPrefs = {
  calcLeverage: 2,
  calcRiskUsd: 10,
  calcStopPct: 5,
  mode: 'overview',
  privacy: false,
}

export const readWidgetSnapshot = (): WidgetSnapshot | null => readJson<WidgetSnapshot>(SNAPSHOT_KEY) ?? null
export const writeWidgetSnapshot = (snapshot: WidgetSnapshot) => writeJson(SNAPSHOT_KEY, snapshot)

export function readWidgetPrefs(): WidgetPrefs {
  const saved = readJson<Partial<WidgetPrefs>>(PREFS_KEY)
  return { ...DEFAULT_WIDGET_PREFS, ...saved }
}

export function writeWidgetPrefs(patch: Partial<WidgetPrefs>): WidgetPrefs {
  const next = { ...readWidgetPrefs(), ...patch }
  writeJson(PREFS_KEY, next)
  return next
}
