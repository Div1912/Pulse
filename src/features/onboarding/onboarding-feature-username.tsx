import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { getLocales } from 'expo-localization'
import { Redirect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'

import { patchMe, saveHandle } from '@/features/auth/auth-api'
import { $prefs, $session, clearSession, patchUser, updatePrefs } from '@/features/auth/session-store'
import { HandleField, type HandleState } from '@/features/handle/handle-field'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { Currency } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

function defaultCurrency(): Currency {
  return getLocales()[0]?.regionCode === 'IN' ? 'INR' : 'USD'
}

/** Required final onboarding step: pick the Pulse username (`name@pulse`), then go straight to Home. */
export function OnboardingFeatureUsername() {
  const router = useRouter()
  const session = useStore($session)
  const prefs = useStore($prefs)
  const { disconnect } = useMobileWallet()
  const [handle, setHandle] = useState<HandleState>({ name: '', status: 'empty' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const onHandle = useCallback((state: HandleState) => setHandle(state), [])

  if (!session) return <Redirect href={ROUTES.start} />
  if (session.user.handle) return <Redirect href={ROUTES.discover} />

  async function save() {
    if (!session || handle.status !== 'ok') return
    setSaving(true)
    setError(null)
    try {
      const { user } = await saveHandle(session.token, handle.name)
      const currency = prefs.setupDone ? prefs.currency : defaultCurrency()
      updatePrefs({ currency, setupDone: true })
      patchUser({ currency, handle: user.handle })
      if (!session.user.local && isBackendConfigured) {
        void patchMe(session.token, { currency }).catch(() => undefined)
      }
      router.replace(ROUTES.discover)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save your Pulse ID. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function switchAccount() {
    await clearSession()
    try {
      await disconnect()
    } finally {
      router.replace(ROUTES.start)
    }
  }

  return (
    <Screen>
      <View style={{ flex: 1, gap: 20, justifyContent: 'center' }}>
        <View style={{ gap: 10 }}>
          <Text style={[text.titleXl, { color: colors.text }]}>Choose your username</Text>
          <Text style={[text.body, { color: colors.textMuted, fontSize: 16, lineHeight: 22 }]}>
            This is your Pulse ID. Friends can send money straight to it, like a UPI ID, without copying a long wallet
            address.
          </Text>
        </View>
        <HandleField onState={onHandle} />
        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
      </View>
      <PrimaryButton
        disabled={handle.status !== 'ok'}
        label={handle.status === 'ok' ? `Continue to Home as ${handle.name}@pulse` : 'Continue to Home'}
        loading={saving}
        onPress={() => void save()}
      />
      <TextButton
        disabled={saving}
        label="Sign out and use a different account"
        onPress={() => void switchAccount()}
        style={{ marginTop: 4 }}
      />
    </Screen>
  )
}
