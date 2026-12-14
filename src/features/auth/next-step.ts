import type { Href } from 'expo-router'

import type { Session } from '@/features/auth/session-store'
import { isBackendConfigured } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'

/** A server-backed account that has not picked its Pulse username yet. Nothing past onboarding opens until it does. */
export const needsUsername = (session: Session | null) =>
  session !== null && !session.user.local && isBackendConfigured && !session.user.handle

/**
 * Where a just-signed-in person goes next:
 * - No username yet → Choose username (`/username`) → Home (`/discover`)
 * - Returning user who already has a username → straight to Home (`/discover`)
 */
export function afterSignIn(session: Session | null, _isNew?: boolean): Href {
  if (needsUsername(session)) return ROUTES.username
  return ROUTES.discover
}
