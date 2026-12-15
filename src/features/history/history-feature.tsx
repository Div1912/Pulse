import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowUpRight,
  ChartCandlestick,
  CheckCircle2,
  CircleAlert,
  Download,
  ExternalLink,
  Gift,
  Receipt,
  Repeat,
  Scale,
  Swords,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Linking, Platform, ScrollView, SectionList, Share, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { $session } from '@/features/auth/session-store'
import { api, ApiError, API_URL } from '@/shared/api/client'
import type { HistoryItem, HistoryKind, HistoryResponse } from '@/shared/api/types'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, renderPulseRefreshScroll } from '@/shared/ui/pulse-refresh'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

type FilterId = 'all' | 'swaps' | 'versus' | 'transfers' | 'predict'

const FILTERS: readonly { id: FilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'swaps', label: 'Swaps' },
  { id: 'versus', label: 'Versus' },
  { id: 'transfers', label: 'Transfers' },
  { id: 'predict', label: 'Predict' },
]

function matchesFilter(kind: HistoryKind, filter: FilterId): boolean {
  if (filter === 'all') return true
  if (filter === 'swaps') return kind === 'buy' || kind === 'sell'
  if (filter === 'versus') return kind === 'versus' || kind === 'perp'
  if (filter === 'transfers') return kind === 'sent' || kind === 'received' || kind === 'paid'
  if (filter === 'predict') return kind === 'stake' || kind === 'claim' || kind === 'faucet'
  return true
}

const KIND_ICON: Record<HistoryKind, LucideIcon> = {
  buy: ArrowDownRight,
  claim: Trophy,
  faucet: Gift,
  other: Repeat,
  paid: Receipt,
  perp: ChartCandlestick,
  received: ArrowDownLeft,
  sell: ArrowUpRight,
  sent: ArrowUpRight,
  stake: Swords,
  versus: Scale,
}

const KIND_LABEL: Record<HistoryKind, string> = {
  buy: 'Swap',
  claim: 'Claim',
  faucet: 'Faucet',
  other: 'Activity',
  paid: 'Payment',
  perp: 'Perps',
  received: 'Received',
  sell: 'Swap',
  sent: 'Sent',
  stake: 'Predict',
  versus: 'Versus',
}

function formatSolFee(sol: number): string {
  if (sol === 0) return '0 SOL'
  const s = sol.toFixed(6).replace(/\.?0+$/, '')
  return `${s} SOL`
}

function solscanTxUrl(signature: string, cluster?: 'mainnet' | 'devnet') {
  return `https://solscan.io/tx/${signature}${cluster === 'devnet' ? '?cluster=devnet' : ''}`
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

function groupByDay(items: HistoryItem[]) {
  const out: { data: HistoryItem[]; title: string }[] = []
  for (const item of items) {
    const title = dayLabel(item.at)
    const last = out[out.length - 1]
    if (last && last.title === title) last.data.push(item)
    else out.push({ data: [item], title })
  }
  return out
}

/**
 * Clean wallet activity feed: swaps, transfers, Versus pairs, perps, and Predict transactions.
 */
export function HistoryFeature() {
  const router = useRouter()
  const session = useStore($session)
  const money = useMoney()
  const [filter, setFilter] = useState<FilterId>('all')
  const [selected, setSelected] = useState<HistoryItem | null>(null)
  const [exporting, setExporting] = useState(false)
  const signedIn = session !== null && !session.user.local

  async function handleExportCsv() {
    if (!session || exporting) return
    setExporting(true)
    try {
      const res = await fetch(`${API_URL}/history/export.csv`, {
        headers: { authorization: `Bearer ${session.token}` },
      })
      if (!res.ok) throw new Error('Could not export CSV right now.')
      const csv = await res.text()
      await Share.share({ message: csv, title: 'pulse-history.csv' })
    } catch {
      // Dismissed or failed quietly.
    } finally {
      setExporting(false)
    }
  }

  const query = useQuery({
    enabled: signedIn,
    queryFn: () => api<HistoryResponse>('/history', { token: session?.token }),
    queryKey: ['history', session?.user.wallet],
    staleTime: 10_000,
  })

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  const grouped = useMemo(() => {
    const items = (query.data?.items ?? []).filter((item) => matchesFilter(item.kind, filter))
    return groupByDay(items)
  }, [filter, query.data?.items])

  return (
    <Screen>
      {/* Clean Minimal Header */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 10,
          minHeight: 46,
        }}
      >
        <Text style={[text.title, { color: colors.text }]}>Activity</Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          {signedIn ? (
            <AppPressable
              accessibilityLabel="Export activity as CSV"
              disabled={exporting}
              onPress={() => void handleExportCsv()}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.pill,
                borderWidth: 1,
                height: 34,
                justifyContent: 'center',
                width: 34,
              }}
            >
              <Download color={colors.textMuted} size={15} />
            </AppPressable>
          ) : null}
          {session ? (
            <AppPressable
              accessibilityLabel="Open wallet on Solscan"
              onPress={() => void Linking.openURL(`https://solscan.io/account/${session.user.wallet}`)}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.pill,
                borderWidth: 1,
                height: 34,
                justifyContent: 'center',
                width: 34,
              }}
            >
              <ExternalLink color={colors.textMuted} size={15} />
            </AppPressable>
          ) : null}
          <AppPressable
            accessibilityLabel="Close"
            onPress={close}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderColor: colors.hairline,
              borderRadius: radius.pill,
              borderWidth: 1,
              height: 34,
              justifyContent: 'center',
              width: 34,
            }}
          >
            <X color={colors.text} size={17} />
          </AppPressable>
        </View>
      </View>

      {signedIn ? (
        <ScrollView
          contentContainerStyle={{ gap: 6, paddingBottom: 10 }}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
        >
          {FILTERS.map((f) => {
            const active = filter === f.id
            return (
              <AppPressable
                key={f.id}
                accessibilityLabel={f.label}
                accessibilityState={{ selected: active }}
                onPress={() => setFilter(f.id)}
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface,
                  borderColor: active ? 'rgba(255,255,255,0.2)' : colors.hairline,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  height: 34,
                  justifyContent: 'center',
                  paddingHorizontal: 13,
                }}
              >
                <Text style={[text.micro, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                  {f.label}
                </Text>
              </AppPressable>
            )
          })}
        </ScrollView>
      ) : null}

      {!signedIn ? (
        <View style={{ flex: 1, gap: 12, justifyContent: 'center' }}>
          <Text style={[text.title, { color: colors.text }]}>Sign in to see activity</Text>
          <PrimaryButton label="Sign in" onPress={() => router.replace(ROUTES.start)} />
        </View>
      ) : query.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : query.isError ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Couldn’t load activity</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {query.error instanceof ApiError ? query.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void query.refetch()} />
        </View>
      ) : (
        <PulseRefresh onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
          <Animated.View entering={FadeInDown.duration(220)} style={{ flex: 1 }}>
            <SectionList
              contentContainerStyle={{ paddingBottom: 32 }}
              initialNumToRender={12}
              keyExtractor={(i) => i.id}
              maxToRenderPerBatch={10}
              overScrollMode="never"
              removeClippedSubviews={Platform.OS === 'android'}
              updateCellsBatchingPeriod={40}
              windowSize={7}
              ListEmptyComponent={
                <Text style={[text.caption, { color: colors.textMuted, paddingTop: 44, textAlign: 'center' }]}>
                  {filter === 'all'
                    ? 'No activity yet. Swaps, transfers, and pairs will appear here.'
                    : `No ${FILTERS.find((f) => f.id === filter)?.label.toLowerCase()} activity yet.`}
                </Text>
              }
              ListFooterComponent={
                <View style={{ gap: 6, paddingTop: 18 }}>
                  {query.data.chainMissing ? (
                    <Text style={[text.micro, { color: colors.riskyFg, textAlign: 'center' }]}>
                      External wallet activity could not be loaded right now.
                    </Text>
                  ) : null}
                  <TextButton label="View trade cost report" onPress={() => router.push(ROUTES.shadow)} />
                </View>
              }
              renderItem={({ index, item, section }) => {
                const Icon = item.ok ? (KIND_ICON[item.kind] ?? Repeat) : CircleAlert
                const incoming =
                  item.kind === 'received' || item.kind === 'sell' || item.kind === 'claim' || item.kind === 'faucet'
                const timeStr = new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                const isDevnet = item.cluster === 'devnet'
                const isLast = index === section.data.length - 1
                const secondaryText = item.subtitle
                  ? item.subtitle
                  : typeof item.feeSol === 'number'
                    ? `Fee ${formatSolFee(item.feeSol)}`
                    : KIND_LABEL[item.kind]

                return (
                  <AppPressable
                    accessibilityLabel={item.title}
                    onPress={() => setSelected(item)}
                    style={{
                      alignItems: 'center',
                      borderBottomColor: colors.hairline,
                      borderBottomWidth: isLast ? 0 : 1,
                      flexDirection: 'row',
                      gap: 12,
                      paddingVertical: 13,
                    }}
                  >
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: !item.ok ? colors.dangerBg : colors.surface,
                        borderColor: !item.ok ? 'rgba(248,98,116,0.28)' : colors.hairline,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        height: 38,
                        justifyContent: 'center',
                        width: 38,
                      }}
                    >
                      <Icon
                        color={!item.ok ? colors.dangerFg : incoming ? colors.up : colors.textMuted}
                        size={17}
                        strokeWidth={1.9}
                      />
                    </View>

                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                        <Text
                          numberOfLines={1}
                          style={[text.bodyStrong, { color: colors.text, flexShrink: 1, fontSize: 14.5 }]}
                        >
                          {item.title}
                        </Text>
                        {isDevnet ? <Text style={[text.micro, { color: colors.textFaint }]}>Devnet</Text> : null}
                      </View>
                      <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
                        {secondaryText}
                      </Text>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      {item.usd !== null ? (
                        <Text
                          style={[
                            text.bodyStrong,
                            tabular,
                            { color: incoming ? colors.up : colors.text, fontSize: 14.5 },
                          ]}
                        >
                          {incoming ? '+' : '−'}
                          {money(Math.abs(item.usd))}
                        </Text>
                      ) : item.tokenAmount ? (
                        <Text style={[text.caption, tabular, { color: incoming ? colors.up : colors.text }]}>
                          {item.tokenAmount}
                        </Text>
                      ) : null}
                      <Text style={[text.micro, tabular, { color: item.ok ? colors.textFaint : colors.dangerFg }]}>
                        {item.ok ? timeStr : 'Failed'}
                      </Text>
                    </View>
                  </AppPressable>
                )
              }}
              renderSectionHeader={({ section }) => (
                <View style={{ backgroundColor: colors.bg, paddingBottom: 4, paddingTop: 14 }}>
                  <Text style={[text.micro, { color: colors.textMuted, fontWeight: '600' }]}>{section.title}</Text>
                </View>
              )}
              renderScrollComponent={renderPulseRefreshScroll}
              sections={grouped}
              showsVerticalScrollIndicator={false}
              stickySectionHeadersEnabled
            />
          </Animated.View>
        </PulseRefresh>
      )}

      {selected ? <HistoryDetailModal item={selected} money={money} onClose={() => setSelected(null)} /> : null}
    </Screen>
  )
}

function HistoryDetailModal({
  item,
  money,
  onClose,
}: {
  item: HistoryItem
  money: (usd: number) => string
  onClose: () => void
}) {
  const isDevnet = item.cluster === 'devnet'
  const feeText =
    typeof item.feeSol === 'number'
      ? `${formatSolFee(item.feeSol)}${item.feeUsd !== null && item.feeUsd !== undefined && item.feeUsd > 0 ? ` (~${money(item.feeUsd)})` : ''}`
      : '~0.000005 SOL'

  return (
    <GlassModal
      onClose={onClose}
      showClose
      subtitle={item.subtitle ?? KIND_LABEL[item.kind]}
      title={item.title}
      tone={item.ok ? 'default' : 'danger'}
      visible
    >
      <View
        style={{
          backgroundColor: 'rgba(255,255,255,0.035)',
          borderColor: 'rgba(255,255,255,0.08)',
          borderRadius: 16,
          borderWidth: 1,
          paddingHorizontal: 14,
          paddingVertical: 4,
        }}
      >
        <DetailRow
          label="Status"
          value={item.ok ? 'Confirmed' : 'Failed'}
          valueColor={item.ok ? colors.up : colors.dangerFg}
          icon={
            item.ok ? <CheckCircle2 color={colors.up} size={14} /> : <CircleAlert color={colors.dangerFg} size={14} />
          }
        />
        <DetailRow label="Network" value={isDevnet ? 'Solana Devnet' : 'Solana Mainnet'} />
        {item.tokenAmount ? <DetailRow label="Amount" value={item.tokenAmount} /> : null}
        {item.usd !== null ? <DetailRow label="Value" value={money(Math.abs(item.usd))} /> : null}
        <DetailRow label="Network fee" value={feeText} />
        <DetailRow
          label="Time"
          last={!item.signature}
          value={new Date(item.at).toLocaleString([], {
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            month: 'short',
          })}
        />
        {item.signature ? <DetailRow label="Signature" last value={shortAddress(item.signature, 8, 8)} /> : null}
      </View>

      {item.signature ? (
        <PrimaryButton
          label="View on Solscan"
          onPress={() => void Linking.openURL(solscanTxUrl(item.signature as string, item.cluster))}
        />
      ) : (
        <PrimaryButton label="Close" onPress={onClose} />
      )}
    </GlassModal>
  )
}

function DetailRow({
  icon,
  label,
  last,
  value,
  valueColor = colors.text,
}: {
  icon?: React.ReactNode
  label: string
  last?: boolean
  value: string
  valueColor?: string
}) {
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 10,
        justifyContent: 'space-between',
        minHeight: 40,
      }}
    >
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 5 }}>
        {icon}
        <Text numberOfLines={1} style={[text.bodyStrong, tabular, { color: valueColor, fontSize: 13.5 }]}>
          {value}
        </Text>
      </View>
    </View>
  )
}
