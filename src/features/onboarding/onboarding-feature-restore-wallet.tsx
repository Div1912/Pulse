import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'

import { finishSignIn } from '@/features/auth/finish-sign-in'
import { afterSignIn } from '@/features/auth/next-step'
import { $session } from '@/features/auth/session-store'
import { fetchBackup, googleSession, type GoogleSessionResponse } from '@/features/google/google-api'
import { $googleAccount, $googleToken } from '@/features/google/google-flow'
import { Field } from '@/features/onboarding/ui/onboarding-ui-field'
import { openSecret, WrongPassphraseError } from '@/features/wallet/pulse-wallet/backup-crypto'
import { isValidMnemonic } from '@/features/wallet/pulse-wallet/derive'
import { ImportPhraseModal } from '@/features/wallet/pulse-wallet/import-phrase-modal'
import { signInWithPulseWallet } from '@/features/wallet/pulse-wallet/sign-in'
import { saveToVault } from '@/features/wallet/pulse-wallet/vault'
import { ApiError } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

/** Back on a new phone: Google finds the saved wallet, the passphrase opens it, and it is signed in right here. */
export function OnboardingFeatureRestoreWallet() {
  const router = useRouter()
  const session = useStore($session)
  const token = useStore($googleToken)
  const cachedAccount = useStore($googleAccount)
  const [found, setFound] = useState<GoogleSessionResponse | null>(cachedAccount)
  const [passphrase, setPassphrase] = useState('')
  const [importOpen, setImportOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!token || cachedAccount) return
    let live = true
    googleSession(token)
      .then((f) => {
        if (!live) return
        $googleAccount.set(f)
        setFound(f)
      })
      .catch(
        (e: unknown) =>
          live && setMessage(e instanceof ApiError ? e.message : 'Could not reach Pulse. Check your connection.'),
      )
    return () => {
      live = false
    }
  }, [cachedAccount, token])

  if (session) return <Redirect href={afterSignIn(session)} />
  if (!token) return <Redirect href={ROUTES.start} />

  function goBack() {
    $googleAccount.set(null)
    $googleToken.set(null)
    router.replace(ROUTES.start)
  }

  async function restore() {
    if (!token || !found?.address) return
    setMessage(null)
    setBusy(true)
    try {
      const backup = await fetchBackup(token)
      const phrase = new TextDecoder().decode(await openSecret(backup.blob, passphrase))
      if (!isValidMnemonic(phrase)) throw new WrongPassphraseError()
      const address = await saveToVault(phrase)
      if (address !== backup.address) throw new Error('mismatch')
      const { isNew } = await signInWithPulseWallet()
      router.replace(await finishSignIn(isNew))
    } catch (error) {
      setMessage(
        error instanceof WrongPassphraseError
          ? 'That passphrase does not open this backup. Check it and try again.'
          : error instanceof ApiError
            ? error.message
            : 'Could not restore the wallet. Try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen>
      <View style={{ marginLeft: -12 }}>
        <BackButton onPress={goBack} />
      </View>
      <View style={{ flex: 1, gap: 20, paddingTop: 16 }}>
        <Text style={[text.titleXl, { color: colors.text }]}>Restore your wallet</Text>
        {!found && !message ? <PulseLoader color={colors.accent} /> : null}
        {found && !found.hasBackup ? (
          <View style={{ gap: 16 }}>
            <Text style={[text.body, { color: colors.textMuted, fontSize: 16, lineHeight: 22 }]}>
              {found.email
                ? `${found.email} has no encrypted Pulse wallet backup.`
                : 'This Google account has no encrypted Pulse wallet backup.'}
            </Text>
            <PrimaryButton label="Continue to wallet setup" onPress={() => router.replace(ROUTES.connect)} />
          </View>
        ) : null}
        {found?.hasBackup && found.address ? (
          <View style={{ gap: 16 }}>
            <Text style={[text.body, { color: colors.textMuted, fontSize: 16, lineHeight: 22 }]}>
              {found.email ? `Welcome back (${found.email}). ` : 'Welcome back. '}
              {'Wallet '}
              <Text style={[tabular, { color: colors.text }]}>{shortAddress(found.address)}</Text>
              {' is backed up on your Google account. Enter your backup passphrase to unlock it.'}
            </Text>
            <Field
              label="Backup passphrase"
              onChangeText={setPassphrase}
              placeholder="Backup passphrase"
              secureTextEntry
              value={passphrase}
            />
          </View>
        ) : null}
        {message ? <Text style={[text.body, { color: colors.dangerFg }]}>{message}</Text> : null}
      </View>
      {found?.hasBackup ? (
        <PrimaryButton
          disabled={passphrase.length === 0}
          label="Restore and sign in"
          loading={busy}
          onPress={() => void restore()}
        />
      ) : null}
      <TextButton
        disabled={busy}
        label="Restore with 12-word recovery phrase"
        onPress={() => setImportOpen(true)}
        style={{ marginTop: 6 }}
      />
      <TextButton disabled={busy} label="Use a different Google account" onPress={goBack} style={{ marginTop: 2 }} />
      <ImportPhraseModal
        expectedAddress={found?.address ?? null}
        onClose={() => setImportOpen(false)}
        onImported={async () => {
          setImportOpen(false)
          setBusy(true)
          try {
            const { isNew } = await signInWithPulseWallet()
            router.replace(await finishSignIn(isNew))
          } catch (error) {
            setMessage(error instanceof ApiError ? error.message : 'Could not sign in with that wallet.')
          } finally {
            setBusy(false)
          }
        }}
        visible={importOpen}
      />
    </Screen>
  )
}
