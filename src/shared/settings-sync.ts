import { $session } from '@/features/auth/session-store'
import { $tradeSettings, saveTradeSettings } from '@/features/settings/trade-settings-store'
import { $buyPresets, setBuyPresets } from '@/features/trade/buy-presets'
import { api, isBackendConfigured } from '@/shared/api/client'
import type { SyncedSettingsPayload, SyncedSettingsResponse } from '@/shared/api/types'
import { readJson, writeJson } from '@/shared/storage'

const TS_KEY = 'pulse.settings.timestamps.v1'

function readTimestamps(): Record<string, number> {
  return readJson<Record<string, number>>(TS_KEY) ?? {}
}

export function stampSetting(key: keyof SyncedSettingsPayload, at = Date.now()) {
  const next = { ...readTimestamps(), [key]: at }
  writeJson(TS_KEY, next)
  return at
}

/** Syncs buy presets, trade settings, screener filters, and Lens risk budget via LWW per-key merge (C3). */
export async function syncAccountSettings(): Promise<SyncedSettingsPayload | null> {
  const session = $session.get()
  if (!session || session.user.local || !isBackendConfigured) return null
  const ts = readTimestamps()
  const payload: Partial<SyncedSettingsPayload> = {
    buyPresets: { updatedAt: ts.buyPresets ?? 0, value: $buyPresets.get() },
    tradeSettings: { updatedAt: ts.tradeSettings ?? 0, value: $tradeSettings.get() },
  }
  try {
    const res = await api<SyncedSettingsResponse>('/settings', {
      body: { settings: payload },
      method: 'PUT',
      token: session.token,
    })
    if (res.settings.buyPresets && res.settings.buyPresets.updatedAt > (ts.buyPresets ?? 0)) {
      setBuyPresets(res.settings.buyPresets.value)
      stampSetting('buyPresets', res.settings.buyPresets.updatedAt)
    }
    if (res.settings.tradeSettings && res.settings.tradeSettings.updatedAt > (ts.tradeSettings ?? 0)) {
      saveTradeSettings(res.settings.tradeSettings.value)
      stampSetting('tradeSettings', res.settings.tradeSettings.updatedAt)
    }
    return res.settings
  } catch {
    return null
  }
}
