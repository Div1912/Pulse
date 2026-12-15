import { atom } from 'nanostores'

import { readJson, writeJson } from '@/shared/storage'

export const DEFAULT_BUY_PRESETS = [10, 25, 50, 100] as const
export const MIN_PRESET_USD = 1
export const MAX_PRESET_USD = 10_000
const STORAGE_KEY = 'pulse.trade.buyPresets.v1'

export function normalizeBuyPresets(raw: unknown): number[] {
  if (!Array.isArray(raw) || raw.length === 0) return [...DEFAULT_BUY_PRESETS]
  const clean = raw
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n) && n >= MIN_PRESET_USD && n <= MAX_PRESET_USD)
    .map((n) => Math.round(n * 100) / 100)
    .slice(0, 4)
  return clean.length >= 3 ? clean : [...DEFAULT_BUY_PRESETS]
}

export const $buyPresets = atom<number[]>(normalizeBuyPresets(readJson<unknown>(STORAGE_KEY)))

export function setBuyPresets(next: readonly number[]): number[] {
  const clean = normalizeBuyPresets([...next])
  $buyPresets.set(clean)
  writeJson(STORAGE_KEY, clean)
  return clean
}

export function updateBuyPreset(index: number, amountUsd: number): number[] {
  const current = [...$buyPresets.get()]
  if (index < 0 || index >= current.length) return current
  if (!Number.isFinite(amountUsd) || amountUsd < MIN_PRESET_USD || amountUsd > MAX_PRESET_USD) return current
  current[index] = Math.round(amountUsd * 100) / 100
  return setBuyPresets(current)
}

export function resetBuyPresets(): number[] {
  return setBuyPresets([...DEFAULT_BUY_PRESETS])
}
