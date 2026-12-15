import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { atom } from 'nanostores'
import { useEffect } from 'react'

import { $session } from '@/features/auth/session-store'
import { api, isBackendConfigured } from '@/shared/api/client'
import type { FeedCard, WatchlistResponse } from '@/shared/api/types'
import { readJson, writeJson } from '@/shared/storage'

const STORAGE_KEY = 'pulse.watchlist.v1'
const MAX_MINTS = 100

function loadInitial(): string[] {
  const raw = readJson<unknown>(STORAGE_KEY)
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is string => typeof x === 'string' && x.length >= 32).slice(0, MAX_MINTS)
}

export const $watchlist = atom<string[]>(loadInitial())

function saveLocal(mints: string[]) {
  const deduped = [...new Set(mints)].slice(0, MAX_MINTS)
  $watchlist.set(deduped)
  writeJson(STORAGE_KEY, deduped)
  return deduped
}

async function syncToServer(mints: string[], merge = false) {
  const session = $session.get()
  if (!session || session.user.local || !isBackendConfigured) return
  try {
    const res = await api<WatchlistResponse>('/watchlist', {
      body: { merge, mints },
      method: 'PUT',
      token: session.token,
    })
    saveLocal(res.mints)
  } catch {
    // Keep local watchlist; will merge on next sync.
  }
}

export function toggleWatchlistMint(mint: string): boolean {
  const current = $watchlist.get()
  const exists = current.includes(mint)
  const next = exists ? current.filter((m) => m !== mint) : [mint, ...current]
  const saved = saveLocal(next)
  void Haptics.selectionAsync()
  void syncToServer(saved, false)
  return !exists
}

export function useWatchlist(fetchCards = false) {
  const mints = useStore($watchlist)
  const session = useStore($session)
  const token = session && !session.user.local && isBackendConfigured ? session.token : null

  // Union-merge local watchlist with account watchlist when signed in.
  useEffect(() => {
    if (!token) return
    let cancelled = false
    void (async () => {
      try {
        const res = await api<WatchlistResponse>('/watchlist', {
          body: { merge: true, mints: $watchlist.get() },
          method: 'PUT',
          token,
        })
        if (!cancelled) saveLocal(res.mints)
      } catch {
        // Ignore offline sync errors.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [token])

  const cardsQuery = useQuery({
    enabled: fetchCards && mints.length > 0 && isBackendConfigured,
    queryFn: async (): Promise<FeedCard[]> => {
      const res = await api<WatchlistResponse>(`/watchlist/cards?mints=${encodeURIComponent(mints.join(','))}`)
      return res.cards ?? []
    },
    queryKey: ['watchlist-cards', mints.join(',')],
    refetchInterval: 20_000,
    staleTime: 15_000,
  })

  return {
    cards: cardsQuery.data ?? [],
    cardsQuery,
    isStarred: (mint: string) => mints.includes(mint),
    mints,
    toggle: toggleWatchlistMint,
  }
}
