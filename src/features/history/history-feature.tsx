import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpRight,
  CircleAlert,
  ChartCandlestick,
  Receipt,
  Repeat,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { Linking, SectionList, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { $session } from '@/features/auth/session-store'
import { api, ApiError } from '@/shared/api/client'
import type { HistoryItem, HistoryResponse } from '@/shared/api/types'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, renderPulseRefreshScroll } from '@/shared/ui/pulse-refresh'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

const ICON: Record<HistoryItem['kind'], LucideIcon> = {
  buy: ArrowDownRight,
  other: Repeat,
  paid: Receipt,
  perp: ChartCandlestick,
  received: ArrowDownLeft,
  sell: ArrowUpRight,
  sent: ArrowUpRight,
}

function dayLabel(at: number) {
  const d = new Date(at)
  const today = new Date()
  const yesterday = new Date(Date.now() - 86_400_000)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
    year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  })
}

function sections(items: HistoryItem[]) {
  const out: { data: HistoryItem[]; title: string }[] = []
  for (const item of items) {
    const title = dayLabel(item.at)
    const last = out[out.length - 1]
    if (last && last.title === title) last.data.push(item)
    else out.push({ data: [item], title })
  }
  return out
}

/** Transaction history: Pulse swaps, sends, payments and receipts, and the wallet's other recent transactions. */
export function HistoryFeature() {
  const router = useRouter()
  const session = useStore($session)
  const money = useMoney()
  const signedIn = session !== null && !session.user.local
  const query = useQuery({
    enabled: signedIn,
    queryFn: () => api<HistoryResponse>('/history', { token: session?.token }),
    queryKey: ['history', session?.user.wallet],
    staleTime: 15_000,
  })
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>History</Text>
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
          <Text style={[text.title, { color: colors.text }]}>Sign in to see your history</Text>
          <PrimaryButton label="Sign up or sign in" onPress={() => router.replace(ROUTES.start)} />
        </View>
      ) : query.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : query.isError ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Couldn’t load your history</Text>
          <Text style={[text.body, { color: colors.textMuted }]}>
            {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <PulseRefresh onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
          <Animated.View entering={FadeInDown.duration(240)} style={{ flex: 1 }}>
            <SectionList
              contentContainerStyle={{ paddingBottom: 24 }}
              keyExtractor={(i) => i.id}
              ListEmptyComponent={
                <Text style={[text.body, { color: colors.textMuted, paddingTop: 40, textAlign: 'center' }]}>
                  Nothing yet. Swaps, sends and payments show up here.
                </Text>
              }
              ListFooterComponent={
                <View style={{ gap: 6, paddingTop: 16 }}>
                  {query.data.chainMissing ? (
                    <Text style={[text.caption, { color: colors.riskyFg, textAlign: 'center' }]}>
                      Other wallet activity could not be read right now.
                    </Text>
                  ) : null}
                  <TextButton label="Shadow Swap: what your trades cost" onPress={() => router.push(ROUTES.shadow)} />
                  {session ? (
                    <TextButton
                      label="See everything on Solscan"
                      onPress={() => void Linking.openURL(`https://solscan.io/account/${session.user.wallet}`)}
                    />
                  ) : null}
                </View>
              }
              renderItem={({ item }) => {
                const Icon = item.ok ? ICON[item.kind] : CircleAlert
                const incoming = item.kind === 'received' || item.kind === 'sell'
                return (
                  <AppPressable
                    accessibilityLabel={item.title}
                    disabled={!item.signature}
                    onPress={() => item.signature && void Linking.openURL(`https://solscan.io/tx/${item.signature}`)}
                    style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 64, paddingVertical: 8 }}
                  >
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: item.ok ? colors.surface2 : colors.dangerBg,
                        borderRadius: 22,
                        height: 44,
                        justifyContent: 'center',
                        width: 44,
                      }}
                    >
                      <Icon color={item.ok ? colors.text : colors.dangerFg} size={20} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
                        {item.title}
                      </Text>
                      <Text style={[text.caption, { color: colors.textMuted }]}>
                        {new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {item.signature ? ` · ${shortAddress(item.signature, 4, 4)}` : ''}
                      </Text>
                    </View>
                    {item.usd !== null ? (
                      <Text style={[text.bodyStrong, tabular, { color: incoming ? colors.up : colors.text }]}>
                        {incoming ? '+' : '−'}
                        {money(Math.abs(item.usd))}
                      </Text>
                    ) : null}
                  </AppPressable>
                )
              }}
              renderSectionHeader={({ section }) => (
                <View style={{ backgroundColor: colors.bg, paddingBottom: 4, paddingTop: 14 }}>
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      backgroundColor: colors.surface,
                      borderRadius: radius.pill,
                      paddingHorizontal: 12,
                      paddingVertical: 4,
                    }}
                  >
                    <Text style={[text.label, { color: colors.textMuted }]}>{section.title}</Text>
                  </View>
                </View>
              )}
              renderScrollComponent={renderPulseRefreshScroll}
              sections={sections(query.data.items)}
              showsVerticalScrollIndicator={false}
              stickySectionHeadersEnabled
            />
          </Animated.View>
        </PulseRefresh>
      )}
    </Screen>
  )
}
