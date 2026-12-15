import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import { deleteExit, fetchExits, putExit } from '@/features/exits/data-access/exits-api'
import type { ExitsResponse } from '@/shared/api/types'

const KEY = ['exits']

export function useExits() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const client = useQueryClient()
  const set = (data: ExitsResponse) => client.setQueryData(KEY, data)

  const query = useQuery({
    enabled: token !== null,
    queryFn: () => fetchExits(token as string),
    queryKey: KEY,
    refetchInterval: 60_000,
    staleTime: 30_000,
  })

  const save = useMutation({
    mutationFn: (args: {
      mint: string
      slPct: number | null
      slPriceUsd?: number | null
      tpPct: number | null
      tpPriceUsd?: number | null
      trailPct: number | null
    }) =>
      putExit(token as string, args.mint, {
        slPct: args.slPct,
        ...(args.slPriceUsd !== undefined ? { slPriceUsd: args.slPriceUsd } : {}),
        tpPct: args.tpPct,
        ...(args.tpPriceUsd !== undefined ? { tpPriceUsd: args.tpPriceUsd } : {}),
        trailPct: args.trailPct,
      }),
    onSuccess: set,
  })

  const remove = useMutation({
    mutationFn: (mint: string) => deleteExit(token as string, mint),
    onSuccess: set,
  })

  return { query, remove, save, set, signedIn: token !== null }
}
