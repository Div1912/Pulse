import { useStore } from '@nanostores/react'
import * as Linking from 'expo-linking'
import { useGlobalSearchParams, useRouter } from 'expo-router'
import { atom } from 'nanostores'
import { useEffect, useRef } from 'react'
import { Text, View } from 'react-native'

import { finishSignIn } from '@/features/auth/finish-sign-in'
import { googleSession } from '@/features/google/google-api'
import {
  $googleAccount,
  $googleIntent,
  $googleToken,
  $pendingGoogleCallbackUrl,
  clearPendingGoogleCallback,
  parseGoogleCallback,
  setGoogleIntent,
} from '@/features/google/google-flow'
import { signInWithPulseWallet } from '@/features/wallet/pulse-wallet/sign-in'
import { vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { ApiError } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

/** What went wrong in the last Google sign-in, shown by the screen the person lands on. */
export const $googleError = atom<string | null>(null)

/**
 * Where Supabase sends the browser back to (pulse://auth-callback#access_token=…).
 * Reads the token reliably across warm `onNewIntent` and cold relaunches, checks whether this Google user is new or
 * returning, auto-signs in if their Pulse wallet is already on this phone, or routes to Restore / Wallet Setup.
 */
export function OnboardingFeatureAuthCallback() {
  const router = useRouter()
  const linkingUrl = Linking.useLinkingURL()
  const pendingUrl = useStore($pendingGoogleCallbackUrl)
  const params = useGlobalSearchParams<{ access_token?: string; error?: string; error_description?: string }>()
  const intent = useStore($googleIntent)
  const handled = useRef(false)

  useEffect(() => {
    if (handled.current) return

    const candidates = [pendingUrl, linkingUrl, Linking.getLinkingURL()]
    let parsed: { error: string } | { token: string } | null = null
    for (const candidate of candidates) {
      if (!candidate) continue
      parsed = parseGoogleCallback(candidate)
      if (parsed) break
    }
    if (!parsed) {
      if (typeof params.access_token === 'string' && params.access_token.length > 0) {
        parsed = { token: params.access_token }
      } else {
        const paramErr =
          typeof params.error_description === 'string'
            ? params.error_description
            : typeof params.error === 'string'
              ? params.error
              : null
        if (paramErr) parsed = { error: paramErr.replace(/\+/g, ' ') }
      }
    }

    if (!parsed) return
    handled.current = true
    clearPendingGoogleCallback()

    if ('error' in parsed) {
      $googleError.set(parsed.error)
      setGoogleIntent('signin')
      router.replace(ROUTES.start)
      return
    }

    $googleError.set(null)
    $googleToken.set(parsed.token)

    if (intent === 'backup') {
      setGoogleIntent('signin')
      router.replace(ROUTES.createWallet)
      return
    }

    void (async () => {
      try {
        const account = await googleSession(parsed.token)
        $googleAccount.set(account)

        const onThisPhone = account.address !== null && account.address === vaultAddress()
        if (onThisPhone) {
          // Returning user whose Pulse wallet is already on this phone: sign in locally and proceed straight ahead.
          try {
            const { isNew } = await signInWithPulseWallet()
            router.replace(await finishSignIn(isNew))
            return
          } catch {
            router.replace(ROUTES.connect)
            return
          }
        }

        router.replace(account.hasBackup ? ROUTES.restoreWallet : ROUTES.connect)
      } catch (error: unknown) {
        $googleToken.set(null)
        $googleError.set(error instanceof ApiError ? error.message : 'Could not reach Pulse. Check your connection.')
        router.replace(ROUTES.start)
      }
    })()
  }, [intent, linkingUrl, params.access_token, params.error, params.error_description, pendingUrl, router])

  // Also check React Native's cold-boot initial URL in case Android restarted the activity from scratch.
  useEffect(() => {
    void Linking.getInitialURL().then((initial) => {
      if (initial && !handled.current && parseGoogleCallback(initial)) {
        $pendingGoogleCallbackUrl.set(initial)
      }
    })
  }, [])

  // Safety fallback if opened with an unreadable deep link.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (!handled.current) {
        $googleError.set('Sign-in did not complete. Please try again.')
        router.replace(ROUTES.start)
      }
    }, 10000)
    return () => clearTimeout(timer)
  }, [router])

  return (
    <Screen>
      <View style={{ alignItems: 'center', flex: 1, gap: 14, justifyContent: 'center' }}>
        <PulseLoader color={colors.accent} size="large" />
        <Text style={[text.body, { color: colors.textMuted }]}>Signing you in…</Text>
      </View>
    </Screen>
  )
}
