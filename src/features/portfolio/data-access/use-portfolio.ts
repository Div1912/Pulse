import { useQuery } from '@tanstack/react-query'

import { fetchPortfolio } from '@/features/portfolio/data-access/portfolio-api'

/** Portfolio stale time is 30 s (ARCHITECTURE §4). Off until a wallet is known. */
export function usePortfolio(address: string | null) {
  return useQuery({
    enabled: address !== null,
    queryFn: () => fetchPortfolio(address as string),
    queryKey: ['portfolio', address],
    refetchInterval: 30_000,
    retry: 1,
    staleTime: 30_000,
  })
}
