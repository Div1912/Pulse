import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import { ActivityIndicator, FlatList, Linking, RefreshControl, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { formatPerpPrice } from '@/features/perps/perp-format'
import { fetchPerpShadow } from '@/features/perps/perps-api'
import { ApiError } from '@/shared/api/client'
import type { PerpMethodView, PerpShadowReport } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { TextButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

const METHOD = { immediate: 'Fill at once', maker_first: 'Maker-first, 30 s', split: 'Two halves, 30 s apart' }

const time = (at: number) =>
  new Date(at).toLocaleString([], { day: 'numeric', hour: '2-digit', minute: '2-digit', month: 'short' })

function useUsd() {
  const money = useMoney()
  return (n: number | null, signed = false) =>
    n === null ? '—' : `${signed ? (n >= 0 ? '+' : '−') : n < 0 ? '−' : ''}${money(Math.abs(n))}`
}

function MethodRow({ label, m, extra }: { extra?: string; label: string; m: PerpMethodView }) {
  const usd = useUsd()
  return (
    <View style={{ gap: 2, paddingVertical: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.label, { color: colors.text }]}>{label}</Text>
        <Text style={[text.label, tabular, { color: colors.text }]}>{usd(m.costUsd)}</Text>
      </View>
      <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
        {m.note ??
          `${extra ? `${extra} · ` : ''}moved ${usd(m.markout1mUsd, true)} in 1 min, ${usd(m.markout5mUsd, true)} in 5 min`}
      </Text>
    </View>
  )
}

function ReportCard({ r }: { r: PerpShadowReport }) {
  return (
    <GroupCard style={{ gap: 2, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>
          {`${r.kind === 'open' ? 'Opened' : 'Closed'} ${r.symbol} · ${r.side} ${r.size.toPrecision(4)}`}
        </Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>{time(r.at)}</Text>
      </View>
      <Text style={[text.caption, tabular, { color: colors.textFaint }]}>
        {`Cost against the mid when you confirmed (${formatPerpPrice(r.arrivalMid)}), fees included`}
      </Text>
      <MethodRow label={r.verified ? 'What you got (verified fill)' : 'What you got'} m={r.actual} />
      <MethodRow label={METHOD.immediate} m={r.immediate} />
      <MethodRow
        extra={
          r.makerFirst.status === 'full'
            ? 'trades went through its price for the full size'
            : r.makerFirst.status === 'partial'
              ? 'part filled by trades through its price, rest crossed at 30 s'
              : r.makerFirst.status === 'none'
                ? 'no trade went through its price; crossed at 30 s'
                : undefined
        }
        label={METHOD.maker_first}
        m={r.makerFirst}
      />
      <MethodRow label={METHOD.split} m={r.split} />
      {!r.done ? (
        <Text style={[text.caption, { color: colors.textFaint }]}>
          Still collecting: the report is complete about 6 minutes after the order.
        </Text>
      ) : null}
      <TextButton
        label="View the order on Solscan"
        onPress={() => void Linking.openURL(`https://solscan.io/tx/${r.signature}`)}
        style={{ alignItems: 'flex-start', height: 36 }}
      />
    </GroupCard>
  )
}

/** Perps Shadow Trade: each real perp market order against three other ways of filling it, and advice after 20. */
export function PerpShadowFeature() {
  const router = useRouter()
  const session = useStore($session)
  const usd = useUsd()
  const query = useQuery({
    enabled: session !== null,
    queryFn: () => fetchPerpShadow(session?.token ?? ''),
    queryKey: ['perp-shadow', session?.user.wallet],
    refetchInterval: 30_000,
  })
  const d = query.data
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.perps))

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Shadow Trade</Text>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>
      {query.isPending ? (
        <ActivityIndicator color={colors.accent} />
      ) : query.isError ? (
        <Text style={[text.body, { color: colors.textMuted }]}>
          {query.error instanceof ApiError ? query.error.message : 'Couldn’t load Shadow Trade.'}
        </Text>
      ) : (
        <FlatList
          data={d?.reports ?? []}
          keyExtractor={(r) => r.id}
          ListEmptyComponent={
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              Place a perp market order. Its report fills in over the next 6 minutes.
            </Text>
          }
          ListHeaderComponent={
            <View style={{ gap: 12, marginBottom: 12 }}>
              <Text style={[text.body, { color: colors.textMuted }]}>
                Pulse records Phoenix’s order book when you confirm, the book 30 seconds later, the trades in between
                and the mark 1 and 5 minutes later. Maker-first counts only trades that went strictly through its price.
                Methods are compared after the 5-minute move, so a cheap fill followed by a bad move is not favoured.
              </Text>
              {d ? (
                <View style={{ backgroundColor: colors.surface, borderRadius: radius.group, gap: 6, padding: 16 }}>
                  <Text style={[text.label, { color: colors.text }]}>Your pattern</Text>
                  <Text style={[text.body, { color: colors.text }]}>
                    {d.method && d.medianSavingUsd !== null && d.rangeUsd
                      ? `${METHOD[d.method]} would have saved a median ${usd(d.medianSavingUsd)} per trade over your ${d.verified} verified trades (90% range ${usd(d.rangeUsd[0])} to ${usd(d.rangeUsd[1])}). Past trades only; not a promise.`
                      : d.verified < d.needed
                        ? `${d.verified} of ${d.needed} verified trades. Advice starts at ${d.needed}.`
                        : (d.reason ?? 'No clear winner yet.')}
                  </Text>
                  {d.makerFullPct !== null ? (
                    <Text style={[text.caption, { color: colors.textMuted }]}>
                      {`Maker-first would have filled in full on ${Math.round(d.makerFullPct)}% of these trades.`}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          }
          refreshControl={
            <RefreshControl
              onRefresh={() => void query.refetch()}
              refreshing={query.isRefetching}
              tintColor={colors.accent}
            />
          }
          renderItem={({ item }) => <ReportCard r={item} />}
          showsVerticalScrollIndicator={false}
        />
      )}
    </Screen>
  )
}
