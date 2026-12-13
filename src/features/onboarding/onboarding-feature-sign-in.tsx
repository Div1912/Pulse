import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Redirect, useRouter } from 'expo-router'
import { Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { signInToPulse } from '@/features/auth/auth-flow'
import { updatePrefs } from '@/features/auth/session-store'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

export function OnboardingFeatureSignIn() {
  const router = useRouter()
  const { account, chain, disconnect, signIn } = useMobileWallet()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  // Nothing to sign with: go back to connecting.
  if (!account) return <Redirect href={ROUTES.connect} />

  async function onSignIn() {
    if (!account) return
    setMessage(null)
    setBusy(true)
    try {
      const { isNew } = await signInToPulse({ account, chain, signIn })
      updatePrefs({ guest: false, onboardingDone: true })
      router.replace(isNew ? ROUTES.setup : ROUTES.discover)
    } catch (error) {
      if (isWalletCancel(error)) return
      setMessage(
        error instanceof ApiError ? error.message : "Couldn't sign in. Check your connection, then tap Sign in again.",
      )
    } finally {
      setBusy(false)
    }
  }

  async function useDifferentWallet() {
    try {
      await disconnect()
    } finally {
      router.replace(ROUTES.connect)
    }
  }

  return (
    <Screen>
      <View style={{ flex: 1, gap: 28, justifyContent: 'center' }}>
        <View style={{ gap: 10 }}>
          <Text style={[text.titleXl, { color: colors.text }]}>Sign in to Pulse</Text>
          <Text style={[text.body, { color: colors.textMuted, fontSize: 16, lineHeight: 22 }]}>
            Sign a message to prove this wallet is yours. It's free and doesn't move any funds.
          </Text>
        </View>

        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface,
            borderRadius: radius.card,
            flexDirection: 'row',
            gap: 14,
            padding: 16,
          }}
        >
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
            <Wallet color={colors.accent} size={22} strokeWidth={1.75} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Connected wallet</Text>
            <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
              {shortAddress(account.address.toString())}
            </Text>
          </View>
        </View>
      </View>

      {message ? <Text style={[text.body, { color: colors.dangerFg, marginBottom: 12 }]}>{message}</Text> : null}
      {__DEV__ && !isBackendConfigured ? (
        <Text style={[text.caption, { color: colors.textFaint, marginBottom: 12 }]}>
          Dev build: no Pulse server is set (EXPO_PUBLIC_API_URL), so sign-in stays on this phone.
        </Text>
      ) : null}
      <PrimaryButton label="Sign in" loading={busy} onPress={() => void onSignIn()} />
      <TextButton
        disabled={busy}
        label="Use a different wallet"
        onPress={() => void useDifferentWallet()}
        style={{ marginTop: 4 }}
      />
    </Screen>
  )
}
