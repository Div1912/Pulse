import { useQuery } from '@tanstack/react-query'

import { api } from '@/shared/api/client'
import type { TokenImagesResponse } from '@/shared/api/types'

/** CoinGecko logos for the given mints (USDC included), so tokens show their real icon instead of a letter. */
export function useTokenImages(mints: string[]) {
  const key = [...new Set(mints)].sort().join(',')
  const query = useQuery({
    enabled: key.length > 0,
    queryFn: () => api<TokenImagesResponse>(`/tokens/images?mints=${key}`),
    queryKey: ['token-images', key],
    staleTime: 60 * 60_000,
  })
  return query.data?.images ?? {}
}
