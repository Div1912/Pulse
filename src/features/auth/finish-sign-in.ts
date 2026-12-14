import type { Href } from 'expo-router'

import { afterSignIn } from '@/features/auth/next-step'
import { $session, clearSession, updatePrefs } from '@/features/auth/session-store'
import { linkGoogle } from '@/features/google/google-api'
import { $googleAccount, $googleToken } from '@/features/google/google-flow'
import { ApiError } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'

/**
 * The last step of every sign-in (external wallet, Seeker, or the Pulse wallet): the wallet must be the one the Google
 * account already uses, the two get linked, and the person is sent on (username, then setup, then Home).
 * Throws an ApiError with a message for the screen to show; the session is dropped when the wallet is the wrong one.
 */
export async function finishSignIn(isNew: boolean): Promise<Href> {
  const session = $session.get()
  const account = $googleAccount.get()
  const token = $googleToken.get()
  const hasGoogleIdentity = account !== null && account.email !== null

  if (session && account?.address && session.user.wallet !== account.address) {
    await clearSession()
    throw new ApiError(
      'wallet_mismatch',
      `Your account uses wallet ${shortAddress(account.address)}. Switch to that wallet and try again.`,
      409,
    )
  }
  if (session && hasGoogleIdentity) {
    if (!token) {
      await clearSession()
      throw new ApiError(
        'google_unverified',
        'Your Google sign-in expired. Please sign in with Google again to bind your wallet.',
        401,
      )
    }
    try {
      await linkGoogle(session.token, token)
    } catch (error) {
      // Strictly enforce 1:1 Google <-> wallet binding before entering the app; never leave an account unlinked.
      await clearSession()
      throw error instanceof ApiError
        ? error
        : new ApiError('link_failed', 'Could not bind this wallet to your Google account. Try again.', 502)
    }
  }
  $googleToken.set(null)
  $googleAccount.set(null)
  updatePrefs({ guest: false, onboardingDone: true })
  return afterSignIn($session.get(), isNew)
}
