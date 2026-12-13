import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'

import { $session } from '@/features/auth/session-store'
import { fetchPractice } from '@/features/practice/practice-api'
import { $practiceOn } from '@/features/practice/practice-store'

/** True when Practice mode is on and there is a server session to keep the practice book. */
export function usePracticeActive() {
  const on = useStore($practiceOn)
  const session = useStore($session)
  return on && session !== null && !session.user.local
}

export function usePracticeBook() {
  const session = useStore($session)
  const active = usePracticeActive()
  return useQuery({
    enabled: active,
    queryFn: () => fetchPractice(session?.token as string),
    queryKey: ['practice', session?.user.wallet],
    refetchInterval: 30_000,
    staleTime: 15_000,
  })
}
