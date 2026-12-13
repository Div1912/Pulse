import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { BadgeDollarSign, Fingerprint, KeyRound } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { Text, View } from 'react-native'

import { updatePrefs } from '@/features/auth/session-store'
import { seekerAvailability, signInWithSeeker } from '@/features/wallet/seeker-connect'
import { isNoWalletFound, isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

const trustLines = [
  { Icon: KeyRound, id: 'keys', label: "Your keys stay in your wallet. Pulse can't move your funds." },
  { Icon: Fingerprint, id: 'approve', label: 'You approve every trade with your fingerprint.' },
  { Icon: BadgeDollarSign, id: 'fee', label: 'No app fee on trades.' },
] as const

export function OnboardingFeatureConnect() {
  const router = useRouter()
  const { connect } = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  // "Sign in with Seeker" only where the Seeker wallet is the one that would answer (a Seeker phone).
  const [seeker, setSeeker] = useState(false)
  useEffect(() => {
    let live = true
    void seekerAvailability().then((a) => live && setSeeker(a === 'certified'))
    return () => {
      live = false
    }
  }, [])

  async function onSeeker() {
    if (busy) return
    setMessage(null)
    setBusy(true)
    try {
      const { isNew } = await signInWithSeeker()
      updatePrefs({ guest: false, onboardingDone: true })
      router.replace(isNew ? ROUTES.setup : ROUTES.discover)
    } catch (error) {
      if (isWalletCancel(error)) return
      setMessage(
        error instanceof ApiError ? error.message : "Couldn't sign in with Seeker. Try again, or use Connect wallet.",
      )
    } finally {
      setBusy(false)
    }
  }

  async function onConnect() {
    setMessage(null)
    setBusy(true)
    try {
      await connect()
      router.replace(ROUTES.signIn)
    } catch (error) {
      // Closing the wallet is a normal outcome: stay here, say nothing.
      if (isWalletCancel(error)) return
      setMessage(
        isNoWalletFound(error)
          ? 'No Solana wallet found on this phone. Install one, or look around first.'
          : "Couldn't reach your wallet. Open it once, then try again.",
      )
    } finally {
      setBusy(false)
    }
  }

  function lookAround() {
    updatePrefs({ guest: true, onboardingDone: true })
    router.replace(ROUTES.discover)
  }

  return (
    <Screen>
      <View style={{ marginLeft: -12 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.welcome))} />
      </View>

      <View style={{ flex: 1, gap: 32, paddingTop: 16 }}>
        <Text style={[text.titleXl, { color: colors.text }]}>Connect your wallet</Text>

        <View style={{ gap: 20 }}>
          {trustLines.map(({ Icon, id, label }) => (
            <View key={id} style={{ alignItems: 'center', flexDirection: 'row', gap: 16 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surface2,
                  borderRadius: 22,
                  height: 44,
                  justifyContent: 'center',
                  width: 44,
                }}
              >
                <Icon color={colors.accent} size={22} strokeWidth={1.75} />
              </View>
              <Text style={[text.body, { color: colors.text, flex: 1, fontSize: 16, lineHeight: 22 }]}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      {message ? <Text style={[text.body, { color: colors.dangerFg, marginBottom: 12 }]}>{message}</Text> : null}
      {seeker ? (
        <SeekerConnectButton
          enabled={!busy}
          onPress={() => void onSeeker()}
          style={{ height: 56, marginBottom: 8 }}
          theme="dark"
          variant="sign-in"
        />
      ) : null}
      <PrimaryButton
        label={seeker ? 'Use another wallet' : 'Connect wallet'}
        loading={busy}
        onPress={() => void onConnect()}
      />
      <TextButton label="Look around first" onPress={lookAround} style={{ marginTop: 4 }} />
    </Screen>
  )
}
