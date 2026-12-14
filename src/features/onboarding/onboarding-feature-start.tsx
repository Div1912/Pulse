import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { afterSignIn } from '@/features/auth/next-step'
import { $session, updatePrefs } from '@/features/auth/session-store'
import { $googleAccount, openGoogleSignIn } from '@/features/google/google-flow'
import { $googleError } from '@/features/onboarding/onboarding-feature-auth-callback'
import { ApiError } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { Screen } from '@/shared/ui/screen'

/** Clean single-entry auth screen. Pulse detects new vs returning accounts automatically after Google sign-in. */
export function OnboardingFeatureStart() {
  const router = useRouter()
  const session = useStore($session)
  const googleError = useStore($googleError)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [notSetUp, setNotSetUp] = useState(false)

  const shownMessage = message ?? googleError

  if (session) return <Redirect href={afterSignIn(session)} />

  async function onGoogle() {
    setMessage(null)
    $googleError.set(null)
    setBusy(true)
    try {
      await openGoogleSignIn('signin')
    } catch (error) {
      setNotSetUp(error instanceof ApiError && error.code === 'google_not_set_up')
      setMessage(error instanceof ApiError ? error.message : "Couldn't open Google sign-in. Check your connection.")
    } finally {
      setBusy(false)
    }
  }

  function lookAround() {
    updatePrefs({ guest: true, onboardingDone: true })
    router.replace(ROUTES.discover)
  }

  function withoutGoogle() {
    $googleAccount.set({ address: null, email: null, handle: null, hasAccount: false, hasBackup: false })
    router.push(ROUTES.connect)
  }

  return (
    <Screen glowOnTop>
      <View style={{ marginLeft: -12 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.welcome))} />
      </View>

      <View style={{ flex: 1, gap: 14, justifyContent: 'center' }}>
        <PulseMark size={40} />
        <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: 40, lineHeight: 44 }}>
          Welcome to Pulse
        </Text>
        <Text style={[text.body, { color: colors.textMuted, fontSize: 16, lineHeight: 22 }]}>
          Trade Solana with full control of your keys.
        </Text>
      </View>

      {shownMessage ? (
        <Text style={[text.body, { color: colors.dangerFg, marginBottom: 12 }]}>{shownMessage}</Text>
      ) : null}
      <PrimaryButton label="Continue with Google" loading={busy} onPress={() => void onGoogle()} />
      {notSetUp ? (
        <TextButton label="Continue without Google (dev)" onPress={withoutGoogle} style={{ marginTop: 4 }} />
      ) : null}
      <TextButton label="Look around first" onPress={lookAround} style={{ marginTop: 4 }} />
      <Text style={[text.caption, { color: colors.textFaint, marginTop: 4, textAlign: 'center' }]}>
        Pulse never holds your keys or funds.
      </Text>
    </Screen>
  )
}
