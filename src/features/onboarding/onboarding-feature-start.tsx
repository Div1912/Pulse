import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { Wallet } from 'lucide-react-native'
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
import { GoogleMark } from '@/shared/ui/google-mark'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { Screen } from '@/shared/ui/screen'

/**
 * Wallet-first Solana Mobile entry screen:
 * Primary CTA = Connect Solana wallet (MWA / Seed Vault / Create / Restore),
 * Secondary CTA = Continue with Google, Tertiary = Browse as guest.
 */
export function OnboardingFeatureStart() {
  const router = useRouter()
  const session = useStore($session)
  const googleError = useStore($googleError)
  const { height, width } = useWindowDimensions()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [notSetUp, setNotSetUp] = useState(false)

  const shownMessage = message ?? googleError
  const [stageHeight, setStageHeight] = useState(Math.round(Math.max(280, height * 0.44)))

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
              fontSize: 32,
              letterSpacing: -0.8,
              lineHeight: 36,
              textAlign: 'center',
            }}
          >
            Welcome to Pulse
          </Text>
          <Text
            style={{
              color: colors.textMuted,
              fontFamily: fonts.regular,
              fontSize: 15,
              lineHeight: 21,
              maxWidth: 320,
              textAlign: 'center',
            }}
          >
            Connect your Solana wallet or create a private key on this device.
          </Text>
        </View>
      </View>

      <View style={{ gap: 10, paddingBottom: 6, paddingHorizontal: 20 }}>
        {shownMessage ? (
          <Text style={[text.caption, { color: colors.dangerFg, textAlign: 'center' }]}>{shownMessage}</Text>
        ) : null}

        {/* Wallet-first primary CTA for Solana Mobile */}
        <PrimaryButton
          icon={<Wallet color={colors.accentInk} size={19} strokeWidth={2.2} />}
          label="Connect Solana wallet"
          onPress={connectWallet}
          style={{ borderRadius: radius.pill }}
        />

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginVertical: 2 }}>
          <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
          <Text style={[text.micro, { color: colors.textFaint, fontFamily: fonts.semibold, letterSpacing: 0.8 }]}>
            OR
          </Text>
          <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
        </View>

        <SecondaryButton
          disabled={busy}
          icon={<GoogleMark size={18} />}
          label={busy ? 'Opening Google…' : 'Continue with Google'}
          onPress={() => void onGoogle()}
          style={{
            backgroundColor: 'rgba(255,255,255,0.06)',
            borderColor: 'rgba(255,255,255,0.14)',
            borderRadius: radius.pill,
            height: 50,
          }}
        />

        {notSetUp ? <TextButton label="Continue without Google (dev)" onPress={connectWallet} /> : null}

        <TextButton
          label="I already trade on desktop"
          onPress={() => router.push(ROUTES.desktopOnboarding)}
          style={{ minHeight: 38, paddingVertical: 4 }}
        />

        <TextButton
          label="Browse markets as guest"
          onPress={lookAround}
          style={{ minHeight: 38, paddingVertical: 4 }}
        />
      </View>
    </Screen>
  )
}
