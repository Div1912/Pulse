import { useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { useExits } from '@/features/exits/data-access/use-exits'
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
  const { query, remove, save, signedIn } = useExits()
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

        <Text style={[text.caption, { color: colors.textMuted }]}>
          Pulse checks the price about once a minute and sends you an alert with Sell buttons when a target is reached.
          It does not sell for you, and a fast move can pass your level before the next check.
        </Text>

        <View style={{ gap: 4 }}>
          <PrimaryButton
            disabled={!signedIn || !alertsOn || (tp === null && sl === null && trail === null)}
            label={active ? 'Update exits' : 'Save exits'}
            loading={save.isPending}
            onPress={() =>
              save.mutate({ mint, slPct: sl, tpPct: tp, trailPct: trail }, { onError: fail, onSuccess: close })
            }
          />
          {active ? (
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
