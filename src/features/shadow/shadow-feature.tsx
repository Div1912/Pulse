import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { X } from 'lucide-react-native'
import { FlatList, Linking, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { api, ApiError } from '@/shared/api/client'
import type { ShadowMethod, ShadowReport, ShadowResponse } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, renderPulseRefreshScroll } from '@/shared/ui/pulse-refresh'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

const METHOD: Record<ShadowMethod, string> = {
  limit: 'Limit order 0.3% better',
  market: 'Market order',
  split: 'Half now, half in 5 min',
}

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** Cost against the CoinGecko price at the moment of the trade, in words. Under a cent reads as "at market". */
function useCostText() {
  const money = useMoney()
  return (usd: number | null) => {
    if (usd === null) return '—'
    if (Math.abs(usd) < 0.005) return 'at market'
    return usd > 0 ? `${money(usd)} worse` : `${money(-usd)} better`
  }
}

function Line({ label, sub, value, strong }: { label: string; strong?: boolean; sub?: string; value: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 36 }}>
      <View style={{ flex: 1 }}>
        <Text style={[strong ? text.label : text.body, { color: colors.text }]}>{label}</Text>
        {sub ? <Text style={[text.caption, { color: colors.textMuted }]}>{sub}</Text> : null}
      </View>
      <Text style={[text.body, tabular, { color: strong ? colors.accent : colors.text }]}>{value}</Text>
    </View>
  )
}

function ReportCard({ r }: { r: ShadowReport }) {
  const money = useMoney()
  const cost = useCostText()
  const limitSub =
    r.limit.status === 'filled'
      ? 'The price traded through it within 15 min, so it could have filled (not confirmed)'
      : r.limit.status === 'not_filled'
        ? 'The price never traded through it; priced with a Jupiter quote at 15 min'
        : r.limit.status === 'unknown'
          ? 'Not enough candle data to tell'
          : 'Waiting for the 15-minute window'
  const splitSub =
    r.split.status === 'done'
      ? 'Estimated from Jupiter quotes taken then (quotes, not fills)'
      : r.split.status === 'missed'
        ? 'A quote could not be taken in time'
        : 'Second half is priced 5 min after the trade'

  return (
    <GroupCard style={{ gap: 4, marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>
          {`${r.side === 'buy' ? 'Bought' : 'Sold'} ${r.symbol} · ${money(r.usd)}`}
        </Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>{time(r.at)}</Text>
      </View>
      <Line
        label="What you did · market"
        sub="Against CoinGecko’s price when you confirmed"
        value={cost(r.marketCostUsd)}
      />
      <Line label="Limit order" sub={limitSub} value={cost(r.limit.costUsd)} />
      <Line label="Split in two" sub={splitSub} value={cost(r.split.costUsd)} />
      {r.done && r.best ? (
        <View style={{ backgroundColor: colors.accentTint, borderRadius: radius.chip, marginTop: 6, padding: 10 }}>
          <Text style={[text.caption, { color: colors.accent }]}>
            {r.best === 'market'
              ? 'By these estimates, your market order was the cheapest way this time.'
              : `By these estimates, ${METHOD[r.best].toLowerCase()} could have cost ${money(r.savingUsd ?? 0)} less. Not a confirmed fill.`}
          </Text>
        </View>
      ) : !r.done ? (
        <Text style={[text.caption, { color: colors.textFaint, marginTop: 6 }]}>
          {`Full report around ${time(r.readyAt)}`}
        </Text>
      ) : null}
      {r.signature ? (
        <TextButton
          label="View the real swap"
          onPress={() => void Linking.openURL(`https://solscan.io/tx/${r.signature}`)}
          style={{ alignItems: 'flex-start', height: 36 }}
        />
      ) : null}
    </GroupCard>
  )
}

/**
 * Shadow Swap: every real Pulse swap is priced two other ways afterwards, with real Jupiter quotes and CoinGecko
 * candles, so you can see which way of trading costs you least. Nothing extra is traded.
 */
export function ShadowFeature() {
  const router = useRouter()
  const session = useStore($session)
  const money = useMoney()
  const signedIn = session !== null && !session.user.local
  const query = useQuery({
    enabled: signedIn,
    queryFn: () => api<ShadowResponse>('/shadow', { token: session?.token }),
    queryKey: ['shadow', session?.user.wallet],
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))
  const data = query.data

  const advice = !data
    ? null
    : data.method === null
      ? `${data.scored} of ${data.needed} trades scored. Pulse gives advice once ${data.needed} are in.`
      : data.method === 'market'
        ? `By these estimates, on your last ${data.scored} trades market orders were the cheapest way.`
        : `By these estimates, on your last ${data.scored} trades a ${METHOD[data.method].toLowerCase()} could have saved a median ${money(data.medianSavingUsd ?? 0)} per trade. Estimates, not fills.`

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Shadow Swap</Text>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>

      {!signedIn ? (
        <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.title, { color: colors.text }]}>Sign in to see your Shadow Swap reports</Text>
          <PrimaryButton label="Sign up or sign in" onPress={() => router.replace(ROUTES.start)} />
        </View>
      ) : query.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : query.isError ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Couldn’t load Shadow Swap</Text>
          <Text style={[text.body, { color: colors.textMuted }]}>
            {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <PulseRefresh onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
          <FlatList
            contentContainerStyle={{ paddingBottom: 24 }}
            data={data?.reports ?? []}
            keyExtractor={(r) => r.id}
            ListEmptyComponent={
              <Text style={[text.body, { color: colors.textMuted, paddingTop: 24, textAlign: 'center' }]}>
                Make a buy or sell in Pulse. About 17 minutes later its Shadow report shows up here.
              </Text>
            }
            ListHeaderComponent={
              <View style={{ gap: 12, marginBottom: 12 }}>
                <Text style={[text.body, { color: colors.textMuted }]}>
                  After each real swap, Pulse estimates the same trade two other ways from Jupiter quotes and CoinGecko
                  candles. These are estimates, not fills: a quote is not a trade, and a candle passing a price does not
                  prove an order there would have filled. Nothing extra is traded.
                </Text>
                {advice ? (
                  <GroupCard style={{ gap: 6 }}>
                    <Text style={[text.label, { color: colors.text }]}>Your pattern</Text>
                    <Text style={[text.body, { color: colors.text }]}>{advice}</Text>
                    {data?.limitFillPct !== null && data?.limitFillPct !== undefined ? (
                      <Text style={[text.caption, { color: colors.textMuted }]}>
                        {`The price traded through the limit on ${Math.round(data.limitFillPct)}% of your trades (a fill was possible, not confirmed).`}
                      </Text>
                    ) : null}
                  </GroupCard>
                ) : null}
              </View>
            }
            renderItem={({ item }) => <ReportCard r={item} />}
            renderScrollComponent={renderPulseRefreshScroll}
            showsVerticalScrollIndicator={false}
          />
        </PulseRefresh>
      )}
      <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
        Prices by Jupiter and CoinGecko. Past trades only; not a promise of savings.
      </Text>
    </Screen>
  )
}
