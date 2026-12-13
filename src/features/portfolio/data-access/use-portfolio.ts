import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import { fetchPortfolio } from '@/features/portfolio/data-access/portfolio-api'

/** Portfolio stale time is 30 s (ARCHITECTURE §4). Off until a wallet is known. */
export function usePortfolio(address: string | null) {
  const session = useStore($session)
  const own = session !== null && !session.user.local && session.user.wallet === address
  return useQuery({
    enabled: address !== null,
    queryFn: () => fetchPortfolio(address as string, own ? session.token : null),
    queryKey: ['portfolio', address, own],
    refetchInterval: 30_000,
    retry: 1,
    staleTime: 30_000,
  })
}
