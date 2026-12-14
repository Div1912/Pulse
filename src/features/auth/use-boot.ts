import type { Href } from 'expo-router'
import { atom } from 'nanostores'
import { useEffect, useRef, useState } from 'react'

import { needsUsername } from '@/features/auth/next-step'
import { fetchMe } from '@/features/auth/auth-api'
import { $prefs, $session, clearSession, hydrateSession, patchUser } from '@/features/auth/session-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'

/** Where the splash hands over to (PRODUCT.md §5 S0 table). Read by app/index.tsx. */
export const $bootTarget = atom<Href | null>(null)

const BOOT_BUDGET_MS = 2000

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function restoreSession() {
  await hydrateSession()
  const session = $session.get()
  if (!session || session.user.local || !isBackendConfigured) return

  try {
    const { user } = await fetchMe(session.token)
    patchUser(user)
  } catch (error) {
    // Only an explicit "not signed in" ends the session; a slow or offline server keeps the cached one.
    if (error instanceof ApiError && error.status === 401) await clearSession()
  }
}

export function useBoot(enabled: boolean) {
  const [ready, setReady] = useState(false)
  const started = useRef(false)

  useEffect(() => {
    if (!enabled || started.current) return
    started.current = true

    void (async () => {
      await Promise.race([restoreSession(), sleep(BOOT_BUDGET_MS)])

      const prefs = $prefs.get()
      let target: Href

      if ($session.get()) {
        target = needsUsername($session.get()) ? ROUTES.username : ROUTES.discover
      } else {
        // Signed out and not browsing as a guest: always start from onboarding (sign up or sign in first).
        target = prefs.guest ? ROUTES.discover : ROUTES.welcome
      }

      $bootTarget.set(target)
      setReady(true)
    })()
  }, [enabled])

  return ready
}
