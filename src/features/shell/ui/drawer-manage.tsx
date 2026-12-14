import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { ArrowLeftRight, ChevronLeft, LogOut, ShieldAlert, SlidersHorizontal, X } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { patchMe, saveHandle } from '@/features/auth/auth-api'
import { $prefs, $session, clearSession, patchUser, updatePrefs } from '@/features/auth/session-store'
import { HandleField, type HandleState } from '@/features/handle/handle-field'
import { closeDrawer } from '@/features/shell/drawer-store'
import { disconnectSeeker } from '@/features/wallet/seeker-connect'
import { isBackendConfigured } from '@/shared/api/client'
import { type Currency } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { ConfirmModal, type ConfirmDialogState } from '@/shared/ui/confirm-modal'
import { glass } from '@/shared/ui/glass'
import { GlassButton, GlassIconButton } from '@/shared/ui/glass-button'
import { GroupCard } from '@/shared/ui/group-card'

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

const CardLabel = ({ children }: { children: string }) => (
  <Text
    style={{
      color: colors.textMuted,
      fontFamily: fonts.bold,
      fontSize: 10.5,
      letterSpacing: 1.3,
      marginBottom: 10,
      textTransform: 'uppercase',
    }}
  >
    {children}
  </Text>
)

/** Quick "Manage" view inside the sidebar drawer with obsidian bento cards and themed Pulse popups. */
export function DrawerManage({ onBack }: { onBack: () => void }) {
  const router = useRouter()
  const session = useStore($session)
  const prefs = useStore($prefs)
  const { disconnect } = useMobileWallet()
  const [handle, setHandle] = useState<HandleState>({ name: '', status: 'empty' })
  const [saving, setSaving] = useState(false)
  const [dialog, setDialog] = useState<ConfirmDialogState | null>(null)
  const onHandle = useCallback((state: HandleState) => setHandle(state), [])

  const user = session?.user
  const synced = !!session && !session.user.local && isBackendConfigured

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
      setDialog({
        body: error instanceof Error ? error.message : 'Please try again.',
        confirmLabel: 'OK',
        eyebrow: 'Pulse ID',
        Icon: ShieldAlert,
        title: "Couldn't save your Pulse ID",
        tone: 'danger',
      })
    } finally {
      setSaving(false)
    }
  }

  function changeLimit(value: number | null) {
    if (value !== null || prefs.lossLimitUsd === null) return save({ lossLimitUsd: value })
    setDialog({
      body: 'Pulse will stop warning you when your losses for the day add up.',
      cancelLabel: 'Keep it',
      confirmLabel: 'Turn off',
      eyebrow: 'Safety guard',
      Icon: ShieldAlert,
      onConfirm: () => save({ lossLimitUsd: null }),
      title: 'Turn off the daily loss limit?',
      tone: 'danger',
    })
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

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 14,
          minHeight: 40,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <GlassIconButton
            accessibilityLabel="Back"
            icon={<ChevronLeft color={colors.text} size={19} strokeWidth={2} />}
            onPress={onBack}
            size={36}
          />
          <Text style={[text.title, { color: colors.text }]}>Manage</Text>
        </View>
        <GlassIconButton
          accessibilityLabel="Close menu"
          icon={<X color={colors.text} size={18} strokeWidth={2} />}
          onPress={closeDrawer}
          size={36}
        />
      </View>

      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        {synced ? (
          <GroupCard style={{ borderRadius: 20, gap: 10, padding: 14 }}>
            <CardLabel>Pulse ID</CardLabel>
            <HandleField current={user?.handle} onState={onHandle} />
            {handle.status === 'ok' ? (
              <PrimaryButton label="Save Pulse ID" loading={saving} onPress={() => void saveId()} />
            ) : null}
          </GroupCard>
        ) : null}

        <GroupCard style={{ borderRadius: 20, padding: 14 }}>
          <CardLabel>Currency</CardLabel>
          <ChoiceChips choices={CURRENCIES} onChange={(currency) => save({ currency })} value={prefs.currency} />
        </GroupCard>

        <GroupCard style={{ borderRadius: 20, padding: 14 }}>
          <CardLabel>Daily loss limit</CardLabel>
          <ChoiceChips choices={LIMITS} onChange={changeLimit} value={prefs.lossLimitUsd} />
        </GroupCard>

        <View style={{ gap: 10, marginTop: 6 }}>
          <GlassButton
            icon={<SlidersHorizontal color={colors.text} size={16} strokeWidth={1.9} />}
            label="All settings"
            onPress={() => {
              closeDrawer()
              router.push(ROUTES.account)
            }}
            style={{ height: 48 }}
            variant="secondary"
          />
          <GlassButton
            icon={<ArrowLeftRight color={colors.text} size={16} strokeWidth={1.9} />}
            label="Switch wallet"
            onPress={() =>
              setDialog({
                body: 'Pulse disconnects this wallet, then you pick another one. Your funds stay safely in your wallet.',
                cancelLabel: 'Cancel',
                confirmLabel: 'Switch',
                eyebrow: 'Wallet',
                Icon: ArrowLeftRight,
                onConfirm: () => void signOut(),
                title: 'Switch wallet?',
                tone: 'accent',
              })
            }
            style={{ backgroundColor: '#16171C', borderColor: glass.edgeSubtle, height: 48 }}
            variant="secondary"
          />
          <GlassButton
            icon={<LogOut color={colors.dangerFg} size={16} strokeWidth={1.9} />}
            label="Sign out"
            labelStyle={{ color: colors.dangerFg }}
            onPress={() =>
              setDialog({
                body: 'Pulse forgets this wallet on your phone. Your funds stay safely in your wallet.',
                cancelLabel: 'Cancel',
                confirmLabel: 'Sign out',
                eyebrow: 'Session',
                Icon: LogOut,
                onConfirm: () => void signOut(),
                title: 'Sign out?',
                tone: 'danger',
              })
            }
            style={{
              backgroundColor: 'rgba(248,98,116,0.12)',
              borderColor: 'rgba(248,98,116,0.28)',
              height: 48,
            }}
            variant="secondary"
          />
        </View>
      </ScrollView>

      <ConfirmModal onClose={() => setDialog(null)} state={dialog} />
    </View>
  )
}
