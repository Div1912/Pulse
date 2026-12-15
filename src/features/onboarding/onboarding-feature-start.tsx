import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { Compass, Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import { afterSignIn } from '@/features/auth/next-step'
import { $session, updatePrefs } from '@/features/auth/session-store'
import { $googleAccount, openGoogleSignIn } from '@/features/google/google-flow'
import { $googleError } from '@/features/onboarding/onboarding-feature-auth-callback'
import { StartShowcaseCard } from '@/features/onboarding/ui/onboarding-ui-video'
import { ApiError } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { GlassButton } from '@/shared/ui/glass-button'
import { GoogleMark } from '@/shared/ui/google-mark'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { Screen } from '@/shared/ui/screen'

/** Clean single-entry auth screen with sequential portrait video showcase + Google / Wallet / Guest entry. */
export function OnboardingFeatureStart() {
  const router = useRouter()
  const session = useStore($session)
  const googleError = useStore($googleError)
  const { height, width } = useWindowDimensions()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [notSetUp, setNotSetUp] = useState(false)

  const shownMessage = message ?? googleError
  const [stageHeight, setStageHeight] = useState(Math.round(Math.max(360, height * 0.58)))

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

  function connectWallet() {
    $googleAccount.set({ address: null, email: null, handle: null, hasAccount: false, hasBackup: false })
    updatePrefs({ onboardingDone: true })
    router.push(ROUTES.connect)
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
    <Screen glowOnTop style={{ paddingHorizontal: 0 }}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          height: 44,
          paddingHorizontal: 10,
        }}
      >
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.welcome))} />
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
        >
          <PulseMark size={24} />
        </View>
      </View>

      <View style={{ alignItems: 'center', flex: 1 }}>
        <View
          onLayout={(e) => {
            const nextH = Math.round(e.nativeEvent.layout.height)
            if (nextH > 120 && Math.abs(nextH - stageHeight) > 2) setStageHeight(nextH)
          }}
          style={{ flex: 1, justifyContent: 'center', width }}
        >
          <StartShowcaseCard height={stageHeight} width={width} />
        </View>

        <View style={{ alignItems: 'center', gap: 6, paddingBottom: 14, paddingHorizontal: 24, paddingTop: 4 }}>
          <Text
            style={{
              color: colors.text,
              fontFamily: fonts.bold,
              fontSize: 36,
              letterSpacing: -1,
              lineHeight: 40,
              textAlign: 'center',
            }}
          >
            Welcome to Pulse
          </Text>
          <Text
            style={{
              color: colors.textMuted,
              fontFamily: fonts.regular,
              fontSize: 15.5,
              lineHeight: 22,
              maxWidth: 320,
              textAlign: 'center',
            }}
          >
            Trade Solana with full control of your keys.
          </Text>
        </View>
      </View>

      <View style={{ paddingBottom: 4, paddingHorizontal: 20 }}>
        {shownMessage ? (
          <Text style={[text.body, { color: colors.dangerFg, marginBottom: 10, textAlign: 'center' }]}>
            {shownMessage}
          </Text>
        ) : null}

        <PrimaryButton
          icon={
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.accentInk,
                borderRadius: 12,
                height: 24,
                justifyContent: 'center',
                width: 24,
              }}
            >
              <GoogleMark size={15} />
            </View>
          }
          label="Continue with Google"
          loading={busy}
          onPress={() => void onGoogle()}
          style={{ borderRadius: radius.pill }}
        />

        {notSetUp ? (
          <TextButton label="Continue without Google (dev)" onPress={withoutGoogle} style={{ marginTop: 6 }} />
        ) : null}

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginVertical: 11 }}>
          <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
          <Text style={[text.micro, { color: colors.textFaint, fontFamily: fonts.bold, letterSpacing: 1 }]}>OR</Text>
          <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <GlassButton
            accessibilityLabel="Connect existing wallet"
            icon={<Wallet color={colors.text} size={19} strokeWidth={1.9} />}
            onPress={connectWallet}
            style={{
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.14)',
              borderRadius: 25,
              height: 50,
              width: 50,
            }}
            variant="icon"
          />
          <SecondaryButton
            icon={<Compass color={colors.text} size={17} strokeWidth={2} />}
            label="Look around first"
            onPress={lookAround}
            style={{
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.14)',
              borderRadius: radius.pill,
              height: 50,
            }}
            wrapperStyle={{ flex: 1 }}
          />
        </View>

        <Text style={[text.caption, { color: colors.textFaint, marginTop: 12, textAlign: 'center' }]}>
          Pulse never holds your keys or funds.
        </Text>
      </View>
    </Screen>
  )
}
