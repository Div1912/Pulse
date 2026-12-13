import { api } from '@/shared/api/client'
import type {
  PredictCall,
  PredictCandles,
  PredictDirection,
  PredictLeaderboard,
  PredictMe,
  PredictState,
  PredictTf,
} from '@/shared/api/types'

export const fetchPredictState = (mint: string, tf: PredictTf, token: string | null) =>
  api<PredictState>(`/predict/state?mint=${mint}&tf=${tf}`, { token })

export const postCall = (
  token: string,
  body: { candleOpen: number; direction: PredictDirection; mint: string; tf: PredictTf },
) => api<{ call: PredictCall }>('/predict', { body, method: 'POST', token })

export const fetchPredictMe = (token: string) => api<PredictMe>('/predict/me', { token })

export const fetchPredictCandles = (mint: string, tf: PredictTf) =>
  api<PredictCandles>(`/predict/candles?mint=${mint}&tf=${tf}`)

export const fetchLeaderboard = (token: string | null, scope: 'seeker' | 'all') =>
  api<PredictLeaderboard>(`/predict/leaderboard?scope=${scope}`, { token })
