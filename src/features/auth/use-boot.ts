import type { Href } from 'expo-router'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { atom } from 'nanostores'
import { useEffect, useRef, useState } from 'react'

import { fetchMe } from '@/features/auth/auth-api'
import { $prefs, $session, clearSession, hydrateSession, patchUser } from '@/features/auth/session-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'

/** Where the splash hands over to (PRODUCT.md §5 S0 table). Read by app/index.tsx. */
export const $bootTarget = atom<Href | null>(null)

const BOOT_BUDGET_MS = 1500
const WALLET_RESTORE_WAIT_MS = 600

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
  const { account } = useMobileWallet()
  const accountRef = useRef(account)
  useEffect(() => {
    accountRef.current = account
  }, [account])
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
        target = ROUTES.discover
      } else {
        // The wallet authorisation is restored from disk a moment after launch; give it a short window.
        const deadline = Date.now() + WALLET_RESTORE_WAIT_MS
        while (!accountRef.current && !prefs.guest && Date.now() < deadline) await sleep(50)

        if (accountRef.current) target = ROUTES.signIn
        else if (prefs.guest) target = ROUTES.discover
        // Signed out and not browsing as a guest: always start from onboarding, then Connect.
        else target = ROUTES.welcome
      }

      $bootTarget.set(target)
      setReady(true)
    })()
  }, [enabled])

  return ready
}
