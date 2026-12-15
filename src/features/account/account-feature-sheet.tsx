import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { ArrowLeftRight, KeyRound, LogOut, ShieldAlert, ShieldCheck, X } from 'lucide-react-native'
import { useCallback, useState, type ReactNode } from 'react'
import { ScrollView, Share, Switch, Text, View } from 'react-native'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { patchMe, saveHandle } from '@/features/auth/auth-api'
import { $prefs, $session, clearSession, displayName, patchUser, updatePrefs } from '@/features/auth/session-store'
import { HandleField, type HandleState } from '@/features/handle/handle-field'
import { $practiceOn, setPracticeOn } from '@/features/practice/practice-store'
import { isLocalPulseWallet } from '@/features/swap/util/sign-order'
import { ImportPhraseModal } from '@/features/wallet/pulse-wallet/import-phrase-modal'
import { RecoveryPhraseModal } from '@/features/wallet/pulse-wallet/recovery-phrase-modal'
import { vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { $walletKind, disconnectSeeker, setWalletKind } from '@/features/wallet/seeker-connect'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import { shortAddress, type Currency } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { ConfirmModal, type ConfirmDialogState } from '@/shared/ui/confirm-modal'
import { glass, Sheen } from '@/shared/ui/glass'
import { GlassButton, GlassIconButton } from '@/shared/ui/glass-button'
import { Screen } from '@/shared/ui/screen'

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

/** S14 Account sheet: profile, currency, alerts, daily loss limit, about, sign out. */
export function AccountFeatureSheet() {
  const router = useRouter()
  const session = useStore($session)
  const walletKind = useStore($walletKind)
  const prefs = useStore($prefs)
  const practiceOn = useStore($practiceOn)
  const [handle, setHandle] = useState<HandleState>({ name: '', status: 'empty' })
  const [savingHandle, setSavingHandle] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [phraseOpen, setPhraseOpen] = useState(false)
  const [dialog, setDialog] = useState<ConfirmDialogState | null>(null)
  const onHandle = useCallback((state: HandleState) => setHandle(state), [])
  const { disconnect } = useMobileWallet()
  const { query, sendTest, setPrefs, turnOn } = useAlerts()

  const user = session?.user
  const name = displayName(user)
  const synced = session && !session.user.local && isBackendConfigured
  const inAppWallet = walletKind === 'pulse' || isLocalPulseWallet(user?.wallet ?? null)

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  /** Saved on the phone first; the server copy is best-effort and never blocks the person. */
  function save(patch: { currency?: Currency; lossLimitUsd?: number | null }) {
    updatePrefs(patch)
    patchUser(patch)
    if (synced) void patchMe(session.token, patch).catch(() => undefined)
  }

  async function saveId() {
    if (!synced || handle.status !== 'ok') return
    setSavingHandle(true)
    try {
      const { user: saved } = await saveHandle(session.token, handle.name)
      patchUser({ handle: saved.handle })
    } catch (error) {
      setDialog({
        body: error instanceof Error ? error.message : 'Please try again.',
        confirmLabel: 'OK',
        eyebrow: 'Pulse ID',
        Icon: ShieldAlert,
        title: 'Couldn’t save your Pulse ID',
        tone: 'danger',
      })
    } finally {
      setSavingHandle(false)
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

  function confirmSignOut() {
    setDialog({
      body:
        $walletKind.get() === 'pulse'
          ? 'You are signed out of Pulse. Your wallet and its recovery phrase stay on this phone, and your funds are untouched.'
          : 'Pulse forgets this wallet on your phone. Your funds stay in your wallet.',
      cancelLabel: 'Cancel',
      confirmLabel: 'Sign out',
      eyebrow: 'Session',
      Icon: LogOut,
      onConfirm: () => void signOut(),
      title: 'Sign out?',
      tone: 'danger',
    })
  }

  function confirmSwitchWallet() {
    setDialog({
      body: 'Pulse disconnects this wallet, then you pick another one. Your funds stay in your wallet.',
      cancelLabel: 'Cancel',
      confirmLabel: 'Switch',
      eyebrow: 'Wallet',
      Icon: ArrowLeftRight,
      onConfirm: () => void signOut(),
      title: 'Switch wallet?',
      tone: 'accent',
    })
  }

  async function signOut() {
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

  const alerts = query.data

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Account</Text>
        <GlassIconButton accessibilityLabel="Close" icon={<X color={colors.text} size={20} />} onPress={close} />
      </View>

      <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <Card>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
            <Text style={[text.headline, { color: colors.text }]}>{name}</Text>
            {user?.isGenesis ? (
              <View
                style={{
                  backgroundColor: colors.accentTint,
                  borderRadius: radius.pill,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                }}
              >
                <Text style={[text.micro, { color: colors.accent }]}>Genesis Token · 2× points</Text>
              </View>
            ) : null}
          </View>
          <Text selectable style={[text.caption, { color: colors.textMuted }]}>
            {user?.wallet}
          </Text>
          {inAppWallet ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              <ShieldCheck color={colors.accent} size={15} />
              <Text style={[text.micro, { color: colors.accent }]}>Pulse Wallet · 1-tap in-app signing active</Text>
            </View>
          ) : null}
          <TextButton
            label="Share address"
            onPress={() => void Share.share({ message: user?.wallet ?? '' })}
            style={{ alignSelf: 'flex-start' }}
          />
        </Card>

        {inAppWallet || vaultAddress() ? (
          <Card>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <KeyRound color={colors.accent} size={18} />
              <Title>Recovery phrase &amp; backup</Title>
            </View>
            <Note>
              Your 12-word recovery phrase is stored only in this phone’s Android Keystore. Back it up offline so you
              can recover your wallet on any device — or in Phantom, Solflare, and Jupiter.
            </Note>
            <PrimaryButton label="Show recovery phrase" onPress={() => setPhraseOpen(true)} />
            <TextButton
              label="Recover / import from 12-word phrase"
              onPress={() => setImportOpen(true)}
              style={{ alignSelf: 'flex-start' }}
            />
          </Card>
        ) : user?.wallet ? (
          <Card>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <KeyRound color={colors.accent} size={18} />
              <Title>1-tap in-app signing &amp; recovery</Title>
            </View>
            <Note>
              {`Swaps currently open your external wallet app to sign. Import the 12-word recovery phrase for ${shortAddress(user.wallet)} to approve trades directly inside Pulse with zero popups.`}
            </Note>
            <PrimaryButton label="Import recovery phrase" onPress={() => setImportOpen(true)} />
          </Card>
        ) : null}

        {synced ? (
          <Card>
            <Title>Pulse ID</Title>
            <HandleField current={user?.handle ?? null} onState={onHandle} />
            {handle.status === 'ok' ? (
              <PrimaryButton
                label={user?.handle ? `Change to ${handle.name}@pulse` : `Save ${handle.name}@pulse`}
                loading={savingHandle}
                onPress={() => void saveId()}
              />
            ) : null}
            <Note>
              People can pay you at this name. If you change it, your old name stays yours for 30 days so nobody else
              can take it.
            </Note>
          </Card>
        ) : null}

        <Card>
          <Title>Currency</Title>
          <ChoiceChips choices={CURRENCIES} onChange={(currency) => save({ currency })} value={prefs.currency} />
          <Note>Rupee values use CoinGecko’s USDC to INR rate. Trades are always settled in USDC.</Note>
        </Card>

        <Card>
          <Title>Alerts</Title>
          {!synced ? (
            <Note>Alerts need a signed-in wallet and the Pulse server.</Note>
          ) : !alerts ? (
            <Note>{query.isError ? 'Could not load alert settings.' : 'Loading…'}</Note>
          ) : !alerts.enabled ? (
            <>
              <Note>Get told when a coin you hold falls fast or its liquidity is pulled.</Note>
              <PrimaryButton
                label="Turn on alerts"
                loading={turnOn.isPending}
                onPress={() =>
                  turnOn.mutate(undefined, {
                    onError: () =>
                      setDialog({
                        body: 'Please try again.',
                        confirmLabel: 'OK',
                        eyebrow: 'Alerts',
                        Icon: ShieldAlert,
                        title: "Couldn't turn on alerts",
                        tone: 'danger',
                      }),
                  })
                }
              />
            </>
          ) : (
            <>
              <ToggleRow
                label="Coin I hold drops 15% in 30 min"
                onChange={(drop) => setPrefs.mutate({ drop })}
                value={alerts.prefs.drop}
              />
              <ToggleRow
                label="Liquidity pulled 30% in 1 hour"
                onChange={(pull) => setPrefs.mutate({ pull })}
                value={alerts.prefs.pull}
              />
              <ToggleRow
                label="A wallet I follow buys $500 or more"
                onChange={(followed) => setPrefs.mutate({ followed })}
                value={alerts.prefs.followed}
              />
              <ToggleRow
                label="Morning summary at 9:00"
                onChange={(summary) => setPrefs.mutate({ summary })}
                value={alerts.prefs.summary}
              />
              <GlassButton
                label="Send test notification"
                loading={sendTest.isPending}
                onPress={() =>
                  sendTest.mutate(undefined, {
                    onError: (err) =>
                      setDialog({
                        body: err instanceof ApiError ? err.message : 'Please try again.',
                        confirmLabel: 'OK',
                        eyebrow: 'Alerts',
                        Icon: ShieldAlert,
                        title: 'Test notification failed',
                        tone: 'danger',
                      }),
                    onSuccess: (res) => {
                      if (res.sent) {
                        setDialog({
                          body: 'Check your Android notification shade — Firebase delivered the test alert.',
                          confirmLabel: 'OK',
                          eyebrow: 'Alerts',
                          Icon: ShieldAlert,
                          title: 'Test alert sent',
                          tone: 'accent',
                        })
                      } else {
                        setDialog({
                          body: res.reason ?? 'Could not send test notification.',
                          confirmLabel: 'OK',
                          eyebrow: 'Alerts',
                          Icon: ShieldAlert,
                          title: 'Notification not sent',
                          tone: 'danger',
                        })
                      }
                    },
                  })
                }
                variant="secondary"
              />
            </>
          )}
        </Card>

        <Card>
          <Title>Practice mode</Title>
          {synced ? <ToggleRow label="Trade with practice money" onChange={setPracticeOn} value={practiceOn} /> : null}
          <Note>
            {synced
              ? 'Buys and sells use live market prices and fill into a $1,000 practice book. Nothing is signed and no real money moves. Practice trades never count for real profit or leaderboards.'
              : 'Practice mode needs a signed-in wallet and the Pulse server.'}
          </Note>
        </Card>

        <Card>
          <Title>Daily loss limit</Title>
          <ChoiceChips choices={LIMITS} onChange={changeLimit} value={prefs.lossLimitUsd} />
          <Note>
            When your realised losses today (IST) on Pulse trades reach this, buying pauses until midnight. Selling
            always works.
          </Note>
        </Card>

        <Card>
          <Title>About</Title>
          <Row label="Network" value="Solana Mainnet" />
          <Row label="Pulse fee" value="$0.00" />
          <Note>
            Pulse never holds your keys: your wallet signs every trade. Market data by CoinGecko. Safety labels are
            advice, not a promise. Not financial advice.
          </Note>
        </Card>

        <TextButton label="Switch wallet" onPress={confirmSwitchWallet} />
        <PrimaryButton label="Sign out" onPress={confirmSignOut} />
      </ScrollView>
      <ConfirmModal onClose={() => setDialog(null)} state={dialog} />
      <RecoveryPhraseModal
        address={user?.wallet ?? vaultAddress()}
        onClose={() => setPhraseOpen(false)}
        visible={phraseOpen}
      />
      <ImportPhraseModal
        expectedAddress={user?.wallet ?? null}
        onClose={() => setImportOpen(false)}
        onImported={async () => {
          setWalletKind('pulse')
          await disconnect().catch(() => undefined)
          setImportOpen(false)
          setDialog({
            body: 'Swaps and sends now sign directly inside Pulse with zero external wallet popups.',
            confirmLabel: 'Nice',
            eyebrow: 'Pulse Wallet',
            Icon: ShieldCheck,
            title: '1-tap in-app signing enabled',
            tone: 'accent',
          })
        }}
        visible={importOpen}
      />
    </Screen>
  )
}

function Card({ children }: { children: ReactNode }) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: glass.edgeSubtle,
          borderRadius: radius.group,
          borderWidth: 1,
          gap: 12,
          overflow: 'hidden',
          padding: 16,
        },
        glass.shadow,
      ]}
    >
      <Sheen strength={0.14} />
      {children}
    </View>
  )
}

function Title({ children }: { children: string }) {
  return <Text style={[text.headline, { color: colors.text }]}>{children}</Text>
}

function Note({ children }: { children: string }) {
  return <Text style={[text.caption, { color: colors.textMuted }]}>{children}</Text>
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.body, { color: colors.text }]}>{value}</Text>
    </View>
  )
}

function ToggleRow({ label, onChange, value }: { label: string; onChange: (value: boolean) => void; value: boolean }) {
  return (
    <View
      style={{ alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between', minHeight: 48 }}
    >
      <Text style={[text.body, { color: colors.text, flex: 1 }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        onValueChange={onChange}
        thumbColor={value ? colors.accent : colors.textMuted}
        trackColor={{ false: colors.surface2, true: colors.accentTint }}
        value={value}
      />
    </View>
  )
}
