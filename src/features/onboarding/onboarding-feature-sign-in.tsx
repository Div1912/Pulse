import { useStore } from '@nanostores/react'
import { Redirect } from 'expo-router'

import { afterSignIn } from '@/features/auth/next-step'
import { $session } from '@/features/auth/session-store'
import { ROUTES } from '@/shared/routes'

/** Legacy `/sign-in` route: wallet sign-in now runs in one step after Google auth on `/connect`. */
export function OnboardingFeatureSignIn() {
  const session = useStore($session)
  return <Redirect href={session ? afterSignIn(session) : ROUTES.start} />
}
