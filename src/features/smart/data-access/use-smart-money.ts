import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import {
  fetchFollows,
  fetchSmartMoney,
  fetchWalletProfile,
  followWallet,
  unfollowWallet,
} from '@/features/smart/data-access/smart-api'
import type { FollowsResponse } from '@/shared/api/types'

/** The ranking is rebuilt on the server every 15 minutes, so a short app-side stale time is plenty. */
export function useSmartMoney() {
  return useQuery({
    queryFn: fetchSmartMoney,
    queryKey: ['smart-money'],
    retry: 1,
    staleTime: 60_000,
  })
}

export function useWalletProfile(address: string) {
  return useQuery({
    queryFn: () => fetchWalletProfile(address),
    queryKey: ['wallet-profile', address],
    retry: 1,
    staleTime: 60_000,
  })
}

const FOLLOWS_KEY = ['follows']

export function useFollows() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const client = useQueryClient()

  const query = useQuery({
    enabled: token !== null,
    queryFn: () => fetchFollows(token as string),
    queryKey: FOLLOWS_KEY,
    staleTime: 30_000,
  })

  const toggle = useMutation({
    mutationFn: ({ follow, wallet }: { follow: boolean; wallet: string }) =>
      follow ? followWallet(token as string, wallet) : unfollowWallet(token as string, wallet),
    onError: () => void client.invalidateQueries({ queryKey: FOLLOWS_KEY }),
    onMutate: async ({ follow, wallet }) => {
      await client.cancelQueries({ queryKey: FOLLOWS_KEY })
      const before = client.getQueryData<FollowsResponse>(FOLLOWS_KEY)
      if (before) {
        const wallets = follow ? [...before.wallets, wallet] : before.wallets.filter((w) => w !== wallet)
        client.setQueryData<FollowsResponse>(FOLLOWS_KEY, { ...before, wallets })
      }
    },
    onSuccess: (data) => client.setQueryData(FOLLOWS_KEY, data),
  })

  return {
    canFollow: token !== null,
    following: new Set(query.data?.wallets ?? []),
    max: query.data?.max ?? 10,
    toggle,
  }
}
