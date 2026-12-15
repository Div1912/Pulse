import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import {
  createPriceAlert,
  fetchPriceAlerts,
  patchPriceAlert,
  removePriceAlert,
} from '@/features/alerts/data-access/price-alerts-api'
import type { PriceAlertDirection, PriceAlertsResponse } from '@/shared/api/types'

const KEY = ['price-alerts']

export function usePriceAlerts() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const client = useQueryClient()

  const query = useQuery({
    enabled: token !== null,
    queryFn: () => fetchPriceAlerts(token!),
    queryKey: KEY,
    staleTime: 30_000,
  })

  const create = useMutation({
    mutationFn: (body: {
      cooldownMin?: number
      currentPriceUsd?: number
      direction: PriceAlertDirection
      kind?: 'spot' | 'perp'
      mint?: string | null
      pct?: number
      repeat?: boolean
      symbol: string
      targetPriceUsd?: number
      windowMin?: number
    }) => createPriceAlert(token!, body),
    onSuccess: (res) => client.setQueryData<PriceAlertsResponse>(KEY, { alerts: res.alerts }),
  })

  const toggle = useMutation({
    mutationFn: ({ enabled, id }: { enabled: boolean; id: string }) => patchPriceAlert(token!, id, { enabled }),
    onSuccess: (res) => client.setQueryData<PriceAlertsResponse>(KEY, { alerts: res.alerts }),
  })

  const remove = useMutation({
    mutationFn: (id: string) => removePriceAlert(token!, id),
    onSuccess: (res) => client.setQueryData<PriceAlertsResponse>(KEY, res),
  })

  return {
    alerts: query.data?.alerts ?? [],
    create,
    query,
    remove,
    signedIn: token !== null,
    toggle,
  }
}
