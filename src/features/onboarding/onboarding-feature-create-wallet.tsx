import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { finishSignIn } from '@/features/auth/finish-sign-in'
import { afterSignIn } from '@/features/auth/next-step'
import { $session } from '@/features/auth/session-store'
import { putBackup } from '@/features/google/google-api'
import { $googleAccount, $googleToken, openGoogleSignIn } from '@/features/google/google-flow'
import { $googleError } from '@/features/onboarding/onboarding-feature-auth-callback'
import { $draft, clearDraft, setStep, startDraft } from '@/features/onboarding/create-wallet-draft'
import { Field } from '@/features/onboarding/ui/onboarding-ui-field'
import { MIN_PASSPHRASE, sealSecret } from '@/features/wallet/pulse-wallet/backup-crypto'
import { addressOf, secretFromMnemonic } from '@/features/wallet/pulse-wallet/derive'
import { signInWithPulseWallet } from '@/features/wallet/pulse-wallet/sign-in'
import { saveToVault, vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { ApiError } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

const Body = ({ children }: { children: string }) => (
  <Text style={[text.body, { color: colors.textMuted, fontSize: 16, lineHeight: 22 }]}>{children}</Text>
)

/**
 * Create wallet: Pulse makes a wallet on this phone. The 12 words are shown once, checked, and kept in the phone's
 * secure storage. An encrypted copy can go to the person's Google account; only their passphrase opens it.
 */
export function OnboardingFeatureCreateWallet() {
  const router = useRouter()
  const session = useStore($session)
  const account = useStore($googleAccount)
  const draft = useStore($draft)
  const token = useStore($googleToken)
  const googleError = useStore($googleError)
  const [typed, setTyped] = useState<[string, string]>(['', ''])
  const [passphrase, setPassphrase] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(googleError)

  useEffect(() => {
    if (!$draft.get()) startDraft()
  }, [])

  if (session) return <Redirect href={afterSignIn(session)} />
  if (!account && !token) return <Redirect href={ROUTES.start} />
  // One Google account is strictly bound to one wallet; existing accounts must verify/restore that wallet instead.
  if (account?.address) return <Redirect href={ROUTES.connect} />
  if (!draft) return null
  const words = draft.mnemonic.split(' ')

  function leave() {
    clearDraft()
    if (router.canGoBack()) router.back()
    else router.replace(ROUTES.connect)
  }

  const verified =
    typed[0].trim().toLowerCase() === words[draft.check[0]] && typed[1].trim().toLowerCase() === words[draft.check[1]]
  const passOk = passphrase.length >= MIN_PASSPHRASE && passphrase === again

  async function saveAndSignIn(withBackup: boolean) {
    if (!draft) return
    if (account?.email && !token) {
      setMessage(
        'Your Google sign-in expired. Reconnect Google before continuing so your wallet links to your account.',
      )
      return
    }
    setMessage(null)
    setBusy(true)
    try {
      const address = await saveToVault(draft.mnemonic)
      if (withBackup && token) {
        const blob = await sealSecret(new TextEncoder().encode(draft.mnemonic), passphrase)
        await putBackup({ accessToken: token, address, blob })
      }
      const { isNew } = await signInWithPulseWallet()
      clearDraft()
      router.replace(await finishSignIn(isNew))
    } catch (error) {
      if (error instanceof ApiError && (error.code === 'backup_exists' || error.code === 'account_has_wallet')) {
        setMessage('This Google account already has a wallet. Go back and restore or verify that wallet instead.')
      } else if (error instanceof ApiError && error.code === 'google_unverified') {
        $googleToken.set(null)
        setMessage('Your Google sign-in expired. Tap Reconnect Google before finishing.')
      } else {
        setMessage(error instanceof ApiError ? error.message : 'Could not finish. Check your connection and try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  async function finish(withBackup: boolean) {
    if (!draft) return
    const existing = vaultAddress()
    if (existing) {
      const nextAddress = addressOf(await secretFromMnemonic(draft.mnemonic))
      if (existing !== nextAddress) {
        Alert.alert(
          'Replace wallet on this phone?',
          `Wallet ${shortAddress(existing)} is currently saved on this device. Make sure you have its 12-word recovery phrase before replacing it.`,
          [
            { style: 'cancel', text: 'Cancel' },
            { onPress: () => void saveAndSignIn(withBackup), style: 'destructive', text: 'Replace' },
          ],
        )
        return
      }
    }
    await saveAndSignIn(withBackup)
  }

  async function connectGoogle() {
    setMessage(null)
    try {
      await openGoogleSignIn('backup')
    } catch (error) {
      setMessage(error instanceof ApiError ? error.message : 'Could not open Google sign-in.')
    }
  }

  return (
    <Screen>
      <View style={{ marginLeft: -12 }}>
        <BackButton
          onPress={draft.step === 'show' ? leave : () => setStep(draft.step === 'backup' ? 'verify' : 'show')}
        />
      </View>

      {draft.step === 'show' ? (
        <>
          <ScrollView contentContainerStyle={{ gap: 18, paddingTop: 16 }} style={{ flex: 1 }}>
            <Text style={[text.titleXl, { color: colors.text }]}>Your recovery phrase</Text>
            <Body>
              These 12 words are your wallet. Write them on paper, in order, and keep them private. Anyone with them can
              take your funds, and Pulse cannot get them back for you.
            </Body>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {words.map((w, i) => (
                <View
                  key={`${i}-${w}`}
                  style={{
                    backgroundColor: colors.surface,
                    borderRadius: radius.button,
                    flexDirection: 'row',
                    gap: 8,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    width: '31.5%',
                  }}
                >
                  <Text style={[text.caption, tabular, { color: colors.textFaint }]}>{i + 1}</Text>
                  <Text style={[text.bodyStrong, { color: colors.text }]}>{w}</Text>
                </View>
              ))}
            </View>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Do not take a screenshot or paste them anywhere. Never type them into another app or website.
            </Text>
          </ScrollView>
          <PrimaryButton label="I wrote them down" onPress={() => setStep('verify')} />
        </>
      ) : null}

      {draft.step === 'verify' ? (
        <>
          <View style={{ flex: 1, gap: 18, paddingTop: 16 }}>
            <Text style={[text.titleXl, { color: colors.text }]}>Check your phrase</Text>
            <Body>{`Type word ${draft.check[0] + 1} and word ${draft.check[1] + 1} from your paper copy.`}</Body>
            <Field
              label={`Word ${draft.check[0] + 1}`}
              onChangeText={(v) => setTyped([v, typed[1]])}
              placeholder={`Word ${draft.check[0] + 1}`}
              value={typed[0]}
            />
            <Field
              label={`Word ${draft.check[1] + 1}`}
              onChangeText={(v) => setTyped([typed[0], v])}
              placeholder={`Word ${draft.check[1] + 1}`}
              value={typed[1]}
            />
          </View>
          <PrimaryButton disabled={!verified} label="Continue" onPress={() => setStep('backup')} />
        </>
      ) : null}

      {draft.step === 'backup' ? (
        <>
          <ScrollView
            contentContainerStyle={{ gap: 18, paddingTop: 16 }}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
          >
            <Text style={[text.titleXl, { color: colors.text }]}>Encrypt Google backup</Text>
            <Body>
              Optional. Save an encrypted copy of your wallet on your Google account so a lost phone is never a lost
              wallet. Only your passphrase can decrypt it — neither Google nor Pulse can read it.
            </Body>
            {token ? (
              <View style={{ gap: 12 }}>
                <Field
                  label="Backup passphrase"
                  onChangeText={setPassphrase}
                  placeholder={`Backup passphrase (${MIN_PASSPHRASE}+ characters)`}
                  secureTextEntry
                  value={passphrase}
                />
                <Field
                  label="Repeat passphrase"
                  onChangeText={setAgain}
                  placeholder="Repeat passphrase"
                  secureTextEntry
                  value={again}
                />
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  If you forget the passphrase, this backup cannot be opened. Your 12 words on paper still work.
                </Text>
              </View>
            ) : (
              <SecondaryButton label="Reconnect Google for backup" onPress={() => void connectGoogle()} />
            )}
            {message ? <Text style={[text.body, { color: colors.dangerFg }]}>{message}</Text> : null}
          </ScrollView>
          {token ? (
            <PrimaryButton
              disabled={!passOk}
              label="Save backup and continue"
              loading={busy}
              onPress={() => void finish(true)}
            />
          ) : null}
          <TextButton
            disabled={busy}
            label={token ? 'Skip backup and continue' : 'Skip backup for now'}
            onPress={() => void finish(false)}
            style={{ marginTop: 4 }}
          />
        </>
      ) : null}
    </Screen>
  )
}
