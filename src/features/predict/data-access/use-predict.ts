import { useStore } from '@nanostores/react'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import {
  fetchPredictCandles,
  fetchLeaderboard,
  fetchPredictMe,
  fetchPredictState,
  postCall,
} from '@/features/predict/data-access/predict-api'
import { previewLeaderboard } from '@/features/predict/data-access/leaderboard-preview'
import type { PredictDirection, PredictState, PredictTf } from '@/shared/api/types'

export function usePredict(mint: string, tf: PredictTf) {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const client = useQueryClient()
  const stateKey = ['predict-state', mint, tf, token !== null]

  const state = useQuery({
    queryFn: () => fetchPredictState(mint, tf, token),
    queryKey: stateKey,
    refetchInterval: 15_000,
    retry: 1,
    staleTime: 5_000,
  })

  const me = useQuery({
    enabled: token !== null,
    queryFn: () => fetchPredictMe(token as string),
    queryKey: ['predict-me'],
    refetchInterval: 30_000,
    staleTime: 15_000,
  })

  const call = useMutation({
    mutationFn: (direction: PredictDirection) => {
      const s = client.getQueryData<PredictState>(stateKey)
      if (!s) throw new Error('no state')
      return postCall(token as string, { candleOpen: s.candleOpen, direction, mint, tf })
    },
    // Either way the server is the source of truth: refetch to show the locked call or the next candle.
    onSettled: () => void client.invalidateQueries({ queryKey: ['predict-state', mint, tf] }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['predict-me'] }),
  })

  return { call, me, signedIn: token !== null, state }
}

/** Milliseconds until `target` by the server's clock: the offset is measured when the state arrived. */
export function useCountdown(state: PredictState | undefined, fetchedAt: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  if (!state) return { lockInMs: 0, opensInMs: 0 }
  const serverNow = state.serverNow + (now - fetchedAt)
  return { lockInMs: state.lockAt - serverNow, opensInMs: state.candleOpen - serverNow }
}

/** Candles of the chosen length, re-read every 5 s so the forming candle keeps moving. */
export function usePredictCandles(mint: string, tf: PredictTf) {
  return useQuery({
    queryFn: () => fetchPredictCandles(mint, tf),
    queryKey: ['predict-candles', mint, tf],
    refetchInterval: 5_000,
    retry: 1,
    staleTime: 0,
  })
}

/** Streak, points, weekly rank and recent calls of the signed-in user. Off while signed out. */
export function usePredictMe() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  return useQuery({
    enabled: token !== null,
    queryFn: () => fetchPredictMe(token as string),
    queryKey: ['predict-me'],
    refetchInterval: 30_000,
    staleTime: 15_000,
  })
}

const UI_PREVIEW = process.env.EXPO_PUBLIC_UI_PREVIEW === '1'

/** Weekly top 50 and the user's own place. Public, but a signed-in user also gets their own entry. */
export function useLeaderboard() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  return useQuery({
    queryFn: () => (UI_PREVIEW ? Promise.resolve(previewLeaderboard()) : fetchLeaderboard(token)),
    queryKey: ['predict-leaderboard', token !== null, UI_PREVIEW],
    refetchInterval: 60_000,
    retry: 1,
    staleTime: 30_000,
  })
}

export const isUiPreview = UI_PREVIEW
