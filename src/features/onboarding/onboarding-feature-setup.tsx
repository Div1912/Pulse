import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { getLocales } from 'expo-localization'
import { Bell, Check } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { patchMe, saveHandle } from '@/features/auth/auth-api'
import { $prefs, $session, displayName, patchUser, updatePrefs } from '@/features/auth/session-store'
import { requestAlertPermission, type AlertPermission } from '@/features/alerts/notification-permission'
import { HandleField, type HandleState } from '@/features/handle/handle-field'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import { type Currency } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

const currencyChoices: readonly Choice<Currency>[] = [
  { id: 'inr', label: '₹  Rupees', value: 'INR' },
  { id: 'usd', label: '$  Dollars', value: 'USD' },
]

const limitChoices: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  { id: '20', label: '$20', value: 20 },
  { id: '50', label: '$50', value: 50 },
  { id: '100', label: '$100', value: 100 },
]

function defaultCurrency(): Currency {
  return getLocales()[0]?.regionCode === 'IN' ? 'INR' : 'USD'
}

function SectionTitle({ children }: { children: string }) {
  return <Text style={[text.headline, { color: colors.text }]}>{children}</Text>
}

export function OnboardingFeatureSetup() {
  const router = useRouter()
  const session = useStore($session)
  const prefs = useStore($prefs)
  const [currency, setCurrency] = useState<Currency>(prefs.setupDone ? prefs.currency : defaultCurrency())
  const [lossLimit, setLossLimit] = useState<number | null>(prefs.lossLimitUsd)
  const [alerts, setAlerts] = useState<AlertPermission | 'idle'>('idle')
  const [asking, setAsking] = useState(false)
  const [handle, setHandle] = useState<HandleState>({ name: '', status: 'empty' })
  const [saving, setSaving] = useState(false)
  const [handleError, setHandleError] = useState<string | null>(null)
  const onHandle = useCallback((state: HandleState) => setHandle(state), [])

  const user = session?.user
  const name = displayName(user)

  async function turnOnAlerts() {
    setAsking(true)
    try {
      setAlerts(await requestAlertPermission())
      updatePrefs({ alertsAsked: true })
    } finally {
      setAsking(false)
    }
  }

  const synced = Boolean(session && !session.user.local && isBackendConfigured)
  const canPickHandle = synced && !session?.user.handle
  const handleBlocks = canPickHandle && (handle.status === 'bad' || handle.status === 'checking')

  async function start() {
    if (canPickHandle && handle.status === 'ok' && session) {
      setSaving(true)
      setHandleError(null)
      try {
        const { user: saved } = await saveHandle(session.token, handle.name)
        patchUser({ handle: saved.handle })
      } catch (error) {
        setHandleError(error instanceof ApiError ? error.message : 'Could not save your Pulse ID. Try again.')
        setSaving(false)
        return
      }
      setSaving(false)
    }
    updatePrefs({ currency, lossLimitUsd: lossLimit, setupDone: true })
    patchUser({ currency, lossLimitUsd: lossLimit })
    // Saved on the phone first; the server copy is best-effort and never blocks the user.
    if (session && !session.user.local && isBackendConfigured) {
      void patchMe(session.token, { currency, lossLimitUsd: lossLimit }).catch(() => undefined)
    }
    router.replace(ROUTES.discover)
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={{ gap: 28, paddingBottom: 24, paddingTop: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: 40, lineHeight: 44 }}>
            Welcome, {name}
          </Text>
          {user?.isGenesis ? (
            <View
              style={{
                alignSelf: 'flex-start',
                backgroundColor: colors.accentTint,
                borderRadius: radius.pill,
                paddingHorizontal: 12,
                paddingVertical: 4,
              }}
            >
              <Text style={[text.label, { color: colors.seeker }]}>Genesis Token · 2× points</Text>
            </View>
          ) : null}
        </View>

        {canPickHandle ? (
          <View style={{ gap: 12 }}>
            <SectionTitle>Pick your Pulse ID</SectionTitle>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Friends send you money to this name, like a UPI ID. No long address to copy. You can skip this and set it
              later.
            </Text>
            <HandleField onState={onHandle} />
            {handleError ? <Text style={[text.caption, { color: colors.dangerFg }]}>{handleError}</Text> : null}
          </View>
        ) : null}

        <View style={{ gap: 12 }}>
          <SectionTitle>Show money in</SectionTitle>
          <ChoiceChips choices={currencyChoices} onChange={setCurrency} value={currency} />
        </View>

        <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 14, padding: 16 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 14 }}>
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
              <Bell color={colors.accent} size={22} strokeWidth={1.75} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[text.bodyStrong, { color: colors.text }]}>Alerts with a Sell button</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                Get pinged when your coin drops or a wallet you follow buys.
              </Text>
            </View>
          </View>
          {alerts === 'granted' ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <Check color={colors.accent} size={18} strokeWidth={2} />
              <Text style={[text.label, { color: colors.accent }]}>Alerts are on</Text>
            </View>
          ) : (
            <>
              <AppPressable
                accessibilityLabel="Turn on alerts"
                disabled={asking}
                onPress={() => void turnOnAlerts()}
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.accentTint,
                  borderColor: colors.accent,
                  borderRadius: radius.button,
                  borderWidth: 1.5,
                  height: 48,
                  justifyContent: 'center',
                }}
              >
                <Text style={[text.label, { color: colors.accent, fontSize: 15 }]}>Turn on alerts</Text>
              </AppPressable>
              {alerts === 'denied' ? (
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  No problem. You can turn this on later in Settings.
                </Text>
              ) : null}
            </>
          )}
        </View>

        <View style={{ gap: 12 }}>
          <SectionTitle>Daily loss limit</SectionTitle>
          <ChoiceChips choices={limitChoices} onChange={setLossLimit} value={lossLimit} />
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Optional. Pauses buys for the rest of the day if your Pulse trades lose this much.
          </Text>
        </View>
      </ScrollView>

      <PrimaryButton
        disabled={handleBlocks}
        label={canPickHandle && handle.status === 'ok' ? `Start as ${handle.name}@pulse` : 'Start'}
        loading={saving}
        onPress={() => void start()}
      />
    </Screen>
  )
}
