import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import { api } from '@/shared/api/client'
import type { PracticePredictResponse } from '@/shared/api/types'

const KEY = ['practice-predict']

export type PredictBuy = { amountUsd: number; eventId: string; marketId: string; side: 'yes' | 'no' }

/** The signed-in person's practice YES/NO positions; null token = guest (nothing to fetch). */
export function usePracticePredict() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const client = useQueryClient()

  const query = useQuery({
    enabled: token !== null,
    queryFn: () => api<PracticePredictResponse>('/practice/predict', { token }),
    queryKey: [...KEY, token],
    refetchInterval: 20_000,
    retry: 1,
  })
  const update = (data: PracticePredictResponse) => client.setQueryData([...KEY, token], data)

  const buy = useMutation({
    mutationFn: (body: PredictBuy) =>
      api<PracticePredictResponse>('/practice/predict/buy', { body, method: 'POST', token }),
    onSuccess: update,
  })
  const sell = useMutation({
    mutationFn: (id: string) =>
      api<PracticePredictResponse>('/practice/predict/sell', { body: { id }, method: 'POST', token }),
    onSuccess: update,
  })
  return { buy, query, sell, signedIn: token !== null }
}
