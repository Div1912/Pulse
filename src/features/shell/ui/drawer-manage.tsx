import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { ChevronLeft } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { patchMe, saveHandle } from '@/features/auth/auth-api'
import { $prefs, $session, clearSession, patchUser, updatePrefs } from '@/features/auth/session-store'
import { HandleField, type HandleState } from '@/features/handle/handle-field'
import { closeDrawer } from '@/features/shell/drawer-store'
import { disconnectSeeker } from '@/features/wallet/seeker-connect'
import { isBackendConfigured } from '@/shared/api/client'
import { type Currency } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { AppPressable } from '@/shared/ui/pressable'

const CURRENCIES: readonly Choice<Currency>[] = [
  { id: 'inr', label: '₹  Rupees', value: 'INR' },
  { id: 'usd', label: '$  Dollars', value: 'USD' },
]

const LIMITS: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  { id: '20', label: '$20', value: 20 },
  { id: '50', label: '$50', value: 50 },
  { id: '100', label: '$100', value: 100 },
]

const Label = ({ children }: { children: string }) => (
  <Text style={[text.label, { color: colors.textMuted, marginTop: 20 }]}>{children}</Text>
)

/** The quick "Manage" view inside the drawer: the few settings people change often. Everything else is on the full Account page. */
export function DrawerManage({ onBack }: { onBack: () => void }) {
  const router = useRouter()
  const session = useStore($session)
  const prefs = useStore($prefs)
  const { disconnect } = useMobileWallet()
  const [handle, setHandle] = useState<HandleState>({ name: '', status: 'empty' })
  const [saving, setSaving] = useState(false)
  const onHandle = useCallback((state: HandleState) => setHandle(state), [])

  const user = session?.user
  const synced = !!session && !session.user.local && isBackendConfigured

  /** Saved on the phone first; the server copy is best-effort and never blocks the person. */
  function save(patch: { currency?: Currency; lossLimitUsd?: number | null }) {
    updatePrefs(patch)
    patchUser(patch)
    if (synced && session) void patchMe(session.token, patch).catch(() => undefined)
  }

  async function saveId() {
    if (!synced || !session || handle.status !== 'ok') return
    setSaving(true)
    try {
      const { user: saved } = await saveHandle(session.token, handle.name)
      patchUser({ handle: saved.handle })
    } catch (error) {
      Alert.alert('Couldn’t save your Pulse ID', error instanceof Error ? error.message : 'Please try again.')
    } finally {
      setSaving(false)
    }
  }

  function changeLimit(value: number | null) {
    if (value !== null || prefs.lossLimitUsd === null) return save({ lossLimitUsd: value })
    Alert.alert('Turn off the daily loss limit?', 'Pulse will stop warning you when your losses for the day add up.', [
      { style: 'cancel', text: 'Keep it' },
      { onPress: () => save({ lossLimitUsd: null }), style: 'destructive', text: 'Turn off' },
    ])
  }

  async function signOut() {
    closeDrawer()
    await clearSession()
    updatePrefs({ guest: false })
    await disconnectSeeker()
    try {
      await disconnect()
    } catch {
      // wallet already disconnected
    }
    router.replace(ROUTES.welcome)
  }

  function confirm(title: string, body: string, action: string) {
    Alert.alert(title, body, [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => void signOut(), style: 'destructive', text: action },
    ])
  }

  return (
    <View style={{ flex: 1 }}>
      <AppPressable
        accessibilityLabel="Back"
        onPress={onBack}
        style={{ alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 48 }}
      >
        <ChevronLeft color={colors.text} size={24} />
        <Text style={[text.titleXl, { color: colors.text }]}>Manage</Text>
      </AppPressable>

      <ScrollView showsVerticalScrollIndicator={false}>
        {synced ? (
          <>
            <Label>Pulse ID</Label>
            <View style={{ gap: 12, marginTop: 10 }}>
              <HandleField current={user?.handle} onState={onHandle} />
              {handle.status === 'ok' ? (
                <PrimaryButton label="Save Pulse ID" loading={saving} onPress={() => void saveId()} />
              ) : null}
            </View>
          </>
        ) : null}

        <Label>Currency</Label>
        <View style={{ marginTop: 10 }}>
          <ChoiceChips choices={CURRENCIES} onChange={(currency) => save({ currency })} value={prefs.currency} />
        </View>

        <Label>Daily loss limit</Label>
        <View style={{ marginTop: 10 }}>
          <ChoiceChips choices={LIMITS} onChange={changeLimit} value={prefs.lossLimitUsd} />
        </View>

        <View style={{ gap: 4, marginTop: 24 }}>
          <TextButton
            label="All settings"
            onPress={() => {
              closeDrawer()
              router.push(ROUTES.account)
            }}
          />
          <TextButton
            label="Switch wallet"
            onPress={() =>
              confirm(
                'Switch wallet?',
                'Pulse disconnects this wallet, then you pick another one. Your funds stay in your wallet.',
                'Switch',
              )
            }
          />
          <TextButton
            label="Sign out"
            onPress={() =>
              confirm(
                'Sign out?',
                'Pulse forgets this wallet on your phone. Your funds stay in your wallet.',
                'Sign out',
              )
            }
          />
        </View>
      </ScrollView>
    </View>
  )
}
