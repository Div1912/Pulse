import { atom } from 'nanostores'

import { readJson, writeJson } from '@/shared/storage'

export type PriorityLevel = 'low' | 'normal' | 'high'

export interface TradeSettings {
  slippageMode: 'auto' | 'custom'
  slippageBps: number
  priorityLevel: PriorityLevel
  mevProtection: boolean
}

export const DEFAULT_TRADE_SETTINGS: TradeSettings = {
  mevProtection: true,
  priorityLevel: 'normal',
  slippageBps: 50,
  slippageMode: 'auto',
}

export const MIN_SLIPPAGE_BPS = 10
export const MAX_SLIPPAGE_BPS = 1000
export const WARN_SLIPPAGE_BPS = 300
const STORAGE_KEY = 'pulse.trade.settings.v1'

function loadSettings(): TradeSettings {
  const raw = readJson<Partial<TradeSettings>>(STORAGE_KEY)
  if (!raw || typeof raw !== 'object') return DEFAULT_TRADE_SETTINGS
  const slippageMode = raw.slippageMode === 'custom' ? 'custom' : 'auto'
  const rawBps = Number(raw.slippageBps)
  const slippageBps =
    Number.isFinite(rawBps) && rawBps >= MIN_SLIPPAGE_BPS && rawBps <= MAX_SLIPPAGE_BPS ? Math.round(rawBps) : 50
  const priorityLevel: PriorityLevel =
    raw.priorityLevel === 'low' || raw.priorityLevel === 'high' ? raw.priorityLevel : 'normal'
  const mevProtection = typeof raw.mevProtection === 'boolean' ? raw.mevProtection : true
  return { mevProtection, priorityLevel, slippageBps, slippageMode }
}

export const $tradeSettings = atom<TradeSettings>(loadSettings())

export function saveTradeSettings(patch: Partial<TradeSettings>): TradeSettings {
  const cur = $tradeSettings.get()
  const rawBps = patch.slippageBps ?? cur.slippageBps
  const slippageBps = Math.max(MIN_SLIPPAGE_BPS, Math.min(MAX_SLIPPAGE_BPS, Math.round(rawBps)))
  const next: TradeSettings = {
    mevProtection: patch.mevProtection ?? cur.mevProtection,
    priorityLevel: patch.priorityLevel ?? cur.priorityLevel,
    slippageBps,
    slippageMode: patch.slippageMode ?? cur.slippageMode,
  }
  $tradeSettings.set(next)
  writeJson(STORAGE_KEY, next)
  return next
}
