import { atom } from 'nanostores'

import { $session } from '@/features/auth/session-store'
import { api, isBackendConfigured } from '@/shared/api/client'
import type { WatchedWalletPref, WatchedWalletsResponse } from '@/shared/api/types'
import { readJson, writeJson } from '@/shared/storage'

const KEY = 'pulse.watched'
const PREFS_KEY = 'pulse.watched.prefs'
const MAX = 50

/** Wallets saved for watch-only viewing (C1). Stored locally and synced to account (max 50) when signed in. */
export const $watched = atom<string[]>(readJson<string[]>(KEY) ?? [])

/** Per-wallet alert preferences (M3). */
export const $watchedPrefs = atom<Record<string, WatchedWalletPref>>(
  readJson<Record<string, WatchedWalletPref>>(PREFS_KEY) ?? {},
)

function saveLocal(wallets: string[]) {
  const clean = [...new Set(wallets)].slice(0, MAX)
  $watched.set(clean)
  writeJson(KEY, clean)
  return clean
}

function savePrefsLocal(prefs: WatchedWalletPref[] | undefined) {
  if (!prefs) return
  const map: Record<string, WatchedWalletPref> = {}
  for (const p of prefs) map[p.address] = p
  $watchedPrefs.set(map)
  writeJson(PREFS_KEY, map)
}

async function syncWatched(wallets: string[], merge = false) {
  const session = $session.get()
  if (!session || session.user.local || !isBackendConfigured) return
  try {
    const res = await api<WatchedWalletsResponse>('/watched', {
      body: { merge, wallets },
      method: 'PUT',
      token: session.token,
    })
    saveLocal(res.wallets)
    savePrefsLocal(res.prefs)
  } catch {
    // Keep local list offline.
  }
}

export function watch(address: string) {
  const next = saveLocal([address, ...$watched.get().filter((a) => a !== address)])
  void syncWatched(next, false)
}

export function unwatch(address: string) {
  const next = saveLocal($watched.get().filter((a) => a !== address))
  void syncWatched(next, false)
}

export async function setWatchedAlertPref(
  address: string,
  patch: Partial<Pick<WatchedWalletPref, 'alertsEnabled' | 'minUsd' | 'sides'>>,
) {
  const cur = $watchedPrefs.get()[address] ?? { address, alertsEnabled: false, minUsd: 500, sides: 'both' as const }
  const optimistic: WatchedWalletPref = { ...cur, ...patch, address }
  const nextMap = { ...$watchedPrefs.get(), [address]: optimistic }
  $watchedPrefs.set(nextMap)
  writeJson(PREFS_KEY, nextMap)
  if (!$watched.get().includes(address)) saveLocal([address, ...$watched.get()])

  const session = $session.get()
  if (!session || session.user.local || !isBackendConfigured) return
  try {
    const res = await api<WatchedWalletsResponse>(`/watched/${encodeURIComponent(address)}/alerts`, {
      body: patch,
      method: 'PUT',
      token: session.token,
    })
    saveLocal(res.wallets)
    savePrefsLocal(res.prefs)
  } catch {
    // Keep local pref until next sync.
  }
}

export function syncWatchedOnSignIn() {
  void syncWatched($watched.get(), true)
}
