import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'

import { requestAlertPermission } from '@/features/alerts/notification-permission'
import { $session } from '@/features/auth/session-store'
import { dismissWatchNotification, syncWatchNotification } from '@/features/watch/lock-screen-watch'
import { fetchWatch, startWatch, stopWatch } from '@/features/watch/watch-api'
import { isBackendConfigured } from '@/shared/api/client'
import type { WatchDurationMin, WatchTargetKind } from '@/shared/api/types'

export function useWatch() {
  const session = useStore($session)
  const queryClient = useQueryClient()
  const signedIn = session !== null && !session.user.local && isBackendConfigured
  const token = session?.token ?? ''
  const wallet = session?.user.wallet ?? ''

  const query = useQuery({
    enabled: signedIn,
    queryFn: () => fetchWatch(token),
    queryKey: ['watch', wallet],
    refetchInterval: (q) => ((q.state.data?.active.length ?? 0) > 0 ? 15_000 : 45_000),
  })

  const start = useMutation({
    mutationFn: async (input: { durationMin: WatchDurationMin; kind: WatchTargetKind; targetId: string }) => {
      await requestAlertPermission()
      return startWatch(token, input)
    },
    onSuccess: async ({ session: started }) => {
      await syncWatchNotification(started)
      void queryClient.invalidateQueries({ queryKey: ['watch', wallet] })
    },
  })

  const stop = useMutation({
    mutationFn: (id: string) => stopWatch(token, id),
    onSuccess: async (_res, id) => {
      if (id === 'all') {
        for (const s of query.data?.active ?? []) await dismissWatchNotification(s.id)
      } else {
        await dismissWatchNotification(id)
      }
      void queryClient.invalidateQueries({ queryKey: ['watch', wallet] })
    },
  })

  return { query, signedIn, start, stop }
}

/** Keeps local lock-screen notifications in step with active & recently ended Trade Watch sessions. */
export function useWatchSync() {
  const { query, signedIn } = useWatch()
  const prevActiveIds = useRef<Set<string>>(new Set())

  useEffect(() => {
    if (!signedIn || !query.data) return
    const nextIds = new Set<string>()
    for (const s of query.data.active) {
      nextIds.add(s.id)
      void syncWatchNotification(s)
    }
    for (const oldId of prevActiveIds.current) {
      if (!nextIds.has(oldId)) {
        const ended = query.data.recent.find((r) => r.id === oldId)
        if (ended && (ended.status === 'expired' || ended.status === 'closed')) {
          void syncWatchNotification(ended)
        } else {
          void dismissWatchNotification(oldId)
        }
      }
    }
    prevActiveIds.current = nextIds
  }, [query.data, signedIn])
}
