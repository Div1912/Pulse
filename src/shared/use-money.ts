import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useCallback } from 'react'

import { $prefs } from '@/features/auth/session-store'
import { api } from '@/shared/api/client'
import type { FxResponse } from '@/shared/api/types'
import { formatMoney } from '@/shared/format'

/** `money(usd)` in the user's display currency. Rupees use CoinGecko's USDC→INR rate, refreshed every 5 min. */
export function useMoney() {
  const currency = useStore($prefs).currency
  const fx = useQuery({
    enabled: currency === 'INR',
    queryFn: () => api<FxResponse>('/fx'),
    queryKey: ['fx'],
    retry: 1,
    staleTime: 5 * 60_000,
  })
  const rate = fx.data?.inrPerUsd ?? null
  return useCallback((usd: number) => formatMoney(usd, currency, rate), [currency, rate])
}
