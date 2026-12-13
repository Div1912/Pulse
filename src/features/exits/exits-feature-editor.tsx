import { useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import { useStore } from '@nanostores/react'
import { useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { $session } from '@/features/auth/session-store'
import { cancelJupiterOrder, createJupiterOrder } from '@/features/exits/data-access/jupiter-orders'
import { useExits } from '@/features/exits/data-access/use-exits'
import { useWalletSigner } from '@/features/wallet/use-wallet-signer'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { useToken } from '@/features/token/data-access/use-token'
import { ApiError } from '@/shared/api/client'
import { formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

const TP: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  ...[25, 50, 100, 200].map((n) => ({ id: String(n), label: `+${n}%`, value: n })),
]
const SL: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  ...[10, 20, 30, 50].map((n) => ({ id: String(n), label: `−${n}%`, value: n })),
]
const TRAIL: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  ...[10, 15, 20, 30].map((n) => ({ id: String(n), label: `${n}%`, value: n })),
]

/** S10 Exit editor: set take-profit and stop-loss alerts for a token you hold. Pulse tells you; you tap to sell. */
export function ExitsFeatureEditor({ mint, symbol }: { mint: string; symbol: string }) {
  const router = useRouter()
  const { query, remove, save, set, signedIn } = useExits()
  const session = useStore($session)
  const signer = useWalletSigner()
  const [jupBusy, setJupBusy] = useState(false)
  const alerts = useAlerts()
  const token = useToken(mint)
  const current = query.data?.exits.find((e) => e.mint === mint) ?? null
  const active = current?.status === 'active' ? current : null
  const [tp, setTp] = useState<number | null>(active?.tpPct ?? 50)
  const [sl, setSl] = useState<number | null>(active?.slPct ?? 20)
  const [trail, setTrail] = useState<number | null>(active?.trailPct ?? null)

  const price = token.data ? Number(token.data.priceUsd) : null
  const alertsOn = alerts.query.data?.enabled === true
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.token(mint)))
  const fail = (error: unknown) =>
    Alert.alert("Couldn't save", error instanceof ApiError ? error.message : 'Please try again.')

  const onchain = active?.orderId ? active : null
  // Jupiter runs one order per token: take-profit + stop-loss together (OCO), or a trailing stop.
  const jupChoice = tp !== null && sl !== null ? { slPct: sl, tpPct: tp } : trail !== null ? { trailPct: trail } : null

  async function jupiter(action: 'create' | 'cancel') {
    if (!session || session.user.local) return
    setJupBusy(true)
    try {
      const args = { mint, pulseToken: session.token, signer, wallet: session.user.wallet }
      const next =
        action === 'create'
          ? jupChoice
            ? await createJupiterOrder({ ...args, amountRaw: null, choice: jupChoice })
            : null
          : await cancelJupiterOrder(args)
      if (next) set(next)
      if (action === 'cancel') close()
    } catch (error) {
      if (!isWalletCancel(error)) fail(error)
    } finally {
      setJupBusy(false)
    }
  }

  const target = (pct: number | null, sign: 1 | -1) =>
    pct === null || price === null || !Number.isFinite(price)
      ? '—'
      : formatUsdPrice(String(price * (1 + (sign * pct) / 100)))

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Exits · {symbol}</Text>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>

      <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 2 }}>
          <Text style={[text.caption, { color: colors.textMuted }]}>Price now</Text>
          <Text style={[text.titleXl, tabular, { color: colors.text }]}>
            {token.data ? formatUsdPrice(token.data.priceUsd) : '…'}
          </Text>
        </View>

        {onchain ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 8, padding: 16 }}>
            <Text style={[text.bodyStrong, { color: colors.accent }]}>Jupiter order is live</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              {onchain.trailPct !== null
                ? `Sells for USDC if ${symbol} falls ${onchain.trailPct}% from its high.`
                : `Sells for USDC at +${onchain.tpPct}% or −${onchain.slPct}%.`}{' '}
              Your tokens wait in your own Jupiter vault and Jupiter sells even while Pulse is closed. To change the
              levels, cancel the order (your wallet signs the withdrawal) and set new ones.
            </Text>
            <PrimaryButton
              label="Cancel order · sign in wallet"
              loading={jupBusy}
              onPress={() => void jupiter('cancel')}
            />
          </View>
        ) : null}

        {current && current.status !== 'active' ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: 16 }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>
              {current.status === 'tp_hit'
                ? 'Take-profit was reached'
                : current.status === 'sl_hit'
                  ? 'Stop-loss was reached'
                  : 'Trailing stop was reached'}
            </Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>Set new exits below if you still hold it.</Text>
          </View>
        ) : null}

        {!signedIn ? (
          <Text style={[text.body, { color: colors.textMuted }]}>Connect your wallet to set exits.</Text>
        ) : !alertsOn && !alerts.query.isPending ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 10, padding: 16 }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>Turn on alerts first</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Exits are alerts. Pulse needs to watch your wallet to tell you when a target is reached.
            </Text>
            <PrimaryButton
              label="Turn on alerts"
              loading={alerts.turnOn.isPending}
              onPress={() => alerts.turnOn.mutate(undefined, { onError: fail })}
            />
          </View>
        ) : null}

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>Take profit</Text>
            <Text style={[text.body, tabular, { color: colors.up }]}>{target(tp, 1)}</Text>
          </View>
          <ChoiceChips choices={TP} onChange={setTp} value={tp} />
        </View>

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>Stop loss</Text>
            <Text style={[text.body, tabular, { color: colors.down }]}>{target(sl, -1)}</Text>
          </View>
          <ChoiceChips choices={SL} onChange={setSl} value={sl} />
        </View>

        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>Trailing stop</Text>
            <Text style={[text.body, tabular, { color: colors.down }]}>
              {trail === null ? '—' : `${trail}% below the high`}
            </Text>
          </View>
          <ChoiceChips choices={TRAIL} onChange={setTrail} value={trail} />
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Follows the highest price since you save it and tells you when the price falls this far from that high.
          </Text>
        </View>

        {!onchain ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 8, padding: 16 }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>Real order with Jupiter</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              {jupChoice === null
                ? 'Pick a take-profit and a stop-loss, or a trailing stop, to place them as one Jupiter order.'
                : 'trailPct' in jupChoice
                  ? `Jupiter sells your ${symbol} for USDC if it falls ${jupChoice.trailPct}% from its high, even with Pulse closed.`
                  : `Jupiter sells your ${symbol} for USDC at +${jupChoice.tpPct}% or −${jupChoice.slPct}%, even with Pulse closed.`}{' '}
              Your wallet signs a deposit into your own Jupiter vault. Minimum $10.
            </Text>
            <PrimaryButton
              disabled={!signedIn || jupChoice === null}
              label="Create Jupiter order · sign in wallet"
              loading={jupBusy}
              onPress={() => void jupiter('create')}
            />
          </View>
        ) : null}

        <Text style={[text.caption, { color: colors.textMuted }]}>
          Pulse alerts: Pulse watches the price live and sends an alert with Sell buttons when a target is reached.
          Alerts do not sell for you; a Jupiter order does.
        </Text>

        <View style={{ gap: 4 }}>
          <PrimaryButton
            disabled={!signedIn || !alertsOn || onchain !== null || (tp === null && sl === null && trail === null)}
            label={active ? 'Update exits' : 'Save exits'}
            loading={save.isPending}
            onPress={() =>
              save.mutate({ mint, slPct: sl, tpPct: tp, trailPct: trail }, { onError: fail, onSuccess: close })
            }
          />
          {active && !onchain ? (
            <TextButton
              disabled={remove.isPending}
              label="Remove exits"
              onPress={() => remove.mutate(mint, { onError: fail, onSuccess: close })}
            />
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  )
}
