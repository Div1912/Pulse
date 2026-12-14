import { useStore } from '@nanostores/react'
import { SeekerConnectButton } from '@solana-mobile/seeker-connect-react-native'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { Redirect, useRouter } from 'expo-router'
import { Plus, ShieldCheck, Wallet } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'

import { signInToPulse } from '@/features/auth/auth-flow'
import { finishSignIn } from '@/features/auth/finish-sign-in'
import { afterSignIn } from '@/features/auth/next-step'
import { $session } from '@/features/auth/session-store'
import { $googleAccount, $googleToken } from '@/features/google/google-flow'
import { clearDraft } from '@/features/onboarding/create-wallet-draft'
import { signInWithPulseWallet } from '@/features/wallet/pulse-wallet/sign-in'
import { vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { seekerAvailability, signInWithSeeker } from '@/features/wallet/seeker-connect'
import { isNoWalletFound, isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

function Option({
  Icon,
  body,
  disabled,
  onPress,
  title,
}: {
  Icon: typeof Wallet
  body: string
  disabled?: boolean
  onPress: () => void
  title: string
}) {
  return (
    <AppPressable
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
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
        <Icon color={colors.accent} size={22} strokeWidth={1.75} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>{title}</Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>{body}</Text>
      </View>
    </AppPressable>
  )
}

/**
 * Wallet step, after Google. The app automatically distinguishes new vs returning accounts:
 * - New account: Create new wallet or Connect existing wallet.
 * - Returning account: verify the linked wallet in one tap.
 */
export function OnboardingFeatureConnect() {
  const router = useRouter()
  const session = useStore($session)
  const { account: mwaAccount, chain, disconnect, signIn } = useMobileWallet()
  const account = useStore($googleAccount)
  const token = useStore($googleToken)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [seeker, setSeeker] = useState(false)

  useEffect(() => {
    let live = true
    void seekerAvailability().then((a) => live && setSeeker(a === 'certified'))
    return () => {
      live = false
    }
  }, [])

  if (session) return <Redirect href={afterSignIn(session)} />
  if (!account) return <Redirect href={ROUTES.start} />

  const expected = account.address
  const returning = expected !== null
  const vault = vaultAddress()
  const isReturningPulseWalletOnPhone = returning && vault !== null && expected === vault

  const googleNeedsReauth = account.email !== null && !token

  function goBackToAuth() {
    $googleAccount.set(null)
    $googleToken.set(null)
    router.replace(ROUTES.start)
  }

  async function run(work: () => Promise<{ isNew: boolean }>, fallback: string) {
    if (googleNeedsReauth) {
      setMessage('Your Google session expired. Go back and sign in with Google again.')
      return
    }
    setMessage(null)
    setBusy(true)
    try {
      const { isNew } = await work()
      const nextRoute = await finishSignIn(isNew)
      router.replace(nextRoute)
    } catch (error) {
      if (isWalletCancel(error)) return
      setMessage(
        isNoWalletFound(error)
          ? 'No Solana wallet app found on this phone. Install Phantom or Solflare, or create a new wallet.'
          : error instanceof ApiError
            ? error.message
            : fallback,
      )
    } finally {
      setBusy(false)
    }
  }

  const onPulseWallet = () => run(signInWithPulseWallet, "Couldn't unlock your Pulse wallet. Try again.")
  const onSeeker = () =>
    run(() => signInWithSeeker(expected), "Couldn't sign in with Seeker. Try again, or connect your wallet.")
  const onConnectExternal = () =>
    run(async () => {
      if (!returning || (mwaAccount && mwaAccount.address.toString() !== expected)) {
        await disconnect().catch(() => undefined)
      }
      return signInToPulse({ chain, expectedAddress: expected, signIn })
    }, "Couldn't reach your wallet. Unlock your wallet app and try again.")

  return (
    <Screen>
      <View style={{ marginLeft: -12 }}>
        <BackButton onPress={goBackToAuth} />
      </View>

      <View style={{ flex: 1, gap: 24, paddingTop: 16 }}>
        <View style={{ gap: 8 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: 38, lineHeight: 42 }}>
            {returning ? (account.handle ? `Welcome back, ${account.handle}` : 'Welcome back') : 'Set up your wallet'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, fontSize: 15, lineHeight: 22 }]}>
            {returning ? (
              <>
                {'Verify wallet '}
                <Text style={[tabular, { color: colors.text }]}>{shortAddress(expected)}</Text>
                {' to continue.'}
              </>
            ) : (
              'Your keys stay with you. Pulse never holds your funds.'
            )}
          </Text>
        </View>

        <View style={{ gap: 12 }}>
          {returning ? (
            isReturningPulseWalletOnPhone ? (
              <Option
                body={`Unlock ${shortAddress(expected)} on this device`}
                disabled={busy}
                Icon={ShieldCheck}
                onPress={() => void onPulseWallet()}
                title="Continue with your Pulse wallet"
              />
            ) : (
              <Option
                body={`Phantom, Solflare, Seeker · ${shortAddress(expected)}`}
                disabled={busy}
                Icon={Wallet}
                onPress={() => void onConnectExternal()}
                title="Verify linked wallet"
              />
            )
          ) : (
            <>
              <Option
                body="12-word recovery phrase stored on this device"
                disabled={busy || googleNeedsReauth}
                Icon={Plus}
                onPress={() => {
                  clearDraft()
                  router.push(ROUTES.createWallet)
                }}
                title="Create new wallet"
              />
              <Option
                body="Phantom, Solflare, Seeker and other Solana wallets"
                disabled={busy || googleNeedsReauth}
                Icon={Wallet}
                onPress={() => void onConnectExternal()}
                title="Connect existing wallet"
              />
            </>
          )}
        </View>
      </View>

      {message ? <Text style={[text.body, { color: colors.dangerFg, marginBottom: 12 }]}>{message}</Text> : null}
      {seeker && !isReturningPulseWalletOnPhone ? (
        <SeekerConnectButton
          enabled={!busy}
          onPress={() => void onSeeker()}
          style={{ height: 56, marginBottom: 8 }}
          theme="dark"
          variant="sign-in"
        />
      ) : null}
      {token || account.email === null ? null : (
        <Text style={[text.caption, { color: colors.textFaint, marginBottom: 4, textAlign: 'center' }]}>
          Google session expired. Go back and sign in again to link your account.
        </Text>
      )}
      <TextButton disabled={busy} label="Use a different Google account" onPress={goBackToAuth} />
    </Screen>
  )
}
