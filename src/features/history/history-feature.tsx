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
  Gift,
  Receipt,
  Repeat,
  Scale,
  Swords,
  Trophy,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { useState } from 'react'
import { Linking, Platform, SectionList, Text, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { $session } from '@/features/auth/session-store'
import { api, ApiError } from '@/shared/api/client'
import type { HistoryItem, HistoryKind, HistoryResponse } from '@/shared/api/types'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { glass } from '@/shared/ui/glass'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, renderPulseRefreshScroll } from '@/shared/ui/pulse-refresh'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

const KIND_META: Record<HistoryKind, { bg: string; fg: string; Icon: LucideIcon; label: string }> = {
  buy: { bg: colors.accentTint, fg: colors.accent, Icon: ArrowDownRight, label: 'Swap Buy' },
  claim: { bg: colors.accentTint, fg: colors.up, Icon: Trophy, label: 'Payout Claim' },
  faucet: { bg: colors.cyanTint, fg: colors.cyan, Icon: Gift, label: 'Devnet Faucet' },
  other: { bg: colors.surface2, fg: colors.textMuted, Icon: Repeat, label: 'On-Chain Activity' },
  paid: { bg: colors.violetTint, fg: colors.violet, Icon: Receipt, label: 'Payment' },
  perp: { bg: colors.cyanTint, fg: colors.cyan, Icon: ChartCandlestick, label: 'Phoenix Perps' },
  received: { bg: colors.accentTint, fg: colors.up, Icon: ArrowDownLeft, label: 'Received' },
  sell: { bg: colors.riskyBg, fg: colors.riskyFg, Icon: ArrowUpRight, label: 'Swap Sell' },
  sent: { bg: colors.surface2, fg: colors.text, Icon: ArrowUpRight, label: 'Sent' },
  stake: { bg: colors.accentTint, fg: colors.accent, Icon: Swords, label: 'Pulse Stake' },
  versus: { bg: colors.violetTint, fg: colors.violet, Icon: Scale, label: 'Versus Pair' },
}

function formatSolFee(sol: number): string {
  if (sol === 0) return 'Free (0 SOL)'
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

/**
 * Full Wallet Activity & History: swaps, sends, receives, Phoenix Perps, Versus pairs,
 * Pulse Exclusive stakes/claims/faucet, plus decoded external on-chain activity with exact network fees.
 */
export function HistoryFeature() {
  const router = useRouter()
  const session = useStore($session)
  const money = useMoney()
  const [selected, setSelected] = useState<HistoryItem | null>(null)
  const signedIn = session !== null && !session.user.local
  const query = useQuery({
    enabled: signedIn,
    queryFn: () => api<HistoryResponse>('/history', { token: session?.token }),
    queryKey: ['history', session?.user.wallet],
    staleTime: 10_000,
  })
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <View>
          <Text style={[text.headline, { color: colors.text }]}>Activity &amp; History</Text>
          <Text style={[text.micro, { color: colors.textMuted }]}>
            On-chain receipts, decoded transfers &amp; gas fees
          </Text>
        </View>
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
              contentContainerStyle={{ paddingBottom: 28 }}
              initialNumToRender={10}
              keyExtractor={(i) => i.id}
              maxToRenderPerBatch={8}
              overScrollMode="never"
              removeClippedSubviews={Platform.OS === 'android'}
              updateCellsBatchingPeriod={40}
              windowSize={7}
              ListEmptyComponent={
                <Text style={[text.body, { color: colors.textMuted, paddingTop: 40, textAlign: 'center' }]}>
                  Nothing yet. Swaps, transfers, Versus pairs, and Pulse stakes show up here with full gas fees.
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
                const meta = KIND_META[item.kind] ?? KIND_META.other
                const Icon = item.ok ? meta.Icon : CircleAlert
                const incoming =
                  item.kind === 'received' || item.kind === 'sell' || item.kind === 'claim' || item.kind === 'faucet'
                const timeStr = new Date(item.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                const hasFee = typeof item.feeSol === 'number'
                const isDevnet = item.cluster === 'devnet'

                return (
                  <AppPressable
                    accessibilityLabel={item.title}
                    onPress={() => setSelected(item)}
                    style={{
                      alignItems: 'center',
                      backgroundColor: colors.surface,
                      borderColor: glass.edgeSubtle,
                      borderRadius: 16,
                      borderWidth: 1,
                      flexDirection: 'row',
                      gap: 12,
                      marginBottom: 8,
                      paddingHorizontal: 12,
                      paddingVertical: 11,
                    }}
                  >
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: item.ok ? meta.bg : colors.dangerBg,
                        borderRadius: 14,
                        height: 42,
                        justifyContent: 'center',
                        width: 42,
                      }}
                    >
                      <Icon color={item.ok ? meta.fg : colors.dangerFg} size={19} />
                    </View>

                    <View style={{ flex: 1, gap: 3 }}>
                      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                        <Text
                          numberOfLines={1}
                          style={[text.bodyStrong, { color: colors.text, flexShrink: 1, fontSize: 14 }]}
                        >
                          {item.title}
                        </Text>
                        {isDevnet ? (
                          <View
                            style={{
                              backgroundColor: colors.accentTint,
                              borderRadius: radius.pill,
                              paddingHorizontal: 6,
                              paddingVertical: 1.5,
                            }}
                          >
                            <Text style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: 9 }}>DEVNET</Text>
                          </View>
                        ) : null}
                      </View>

                      {item.subtitle ? (
                        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted, fontSize: 12 }]}>
                          {item.subtitle}
                        </Text>
                      ) : null}

                      <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        <Text style={[text.micro, tabular, { color: colors.textFaint }]}>{timeStr}</Text>
                        {hasFee ? (
                          <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                            {`· Fee ${formatSolFee(item.feeSol as number)}`}
                          </Text>
                        ) : null}
                        {item.signature ? (
                          <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                            {`· ${shortAddress(item.signature, 4, 4)}`}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <View style={{ alignItems: 'flex-end', gap: 2 }}>
                      {item.usd !== null ? (
                        <Text
                          style={[
                            text.bodyStrong,
                            tabular,
                            { color: incoming ? colors.up : colors.text, fontSize: 14 },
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
                      <Text style={[text.micro, { color: item.ok ? colors.textFaint : colors.dangerFg }]}>
                        {item.ok ? 'Details' : 'Failed'}
                      </Text>
                    </View>
                  </AppPressable>
                )
              }}
              renderSectionHeader={({ section }) => (
                <View style={{ backgroundColor: colors.bg, paddingBottom: 6, paddingTop: 12 }}>
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      backgroundColor: colors.surface,
                      borderColor: glass.edgeSubtle,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      paddingHorizontal: 11,
                      paddingVertical: 4,
                    }}
                  >
                    <Text style={[text.micro, { color: colors.textMuted, fontFamily: fonts.semibold }]}>
                      {section.title}
                    </Text>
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
  const meta = KIND_META[item.kind] ?? KIND_META.other
  const isDevnet = item.cluster === 'devnet'
  const feeText =
    typeof item.feeSol === 'number'
      ? `${formatSolFee(item.feeSol)}${item.feeUsd !== null && item.feeUsd !== undefined && item.feeUsd > 0 ? ` (≈ ${money(item.feeUsd)})` : ''}`
      : 'Standard Solana fee (~0.000005 SOL)'

  return (
    <GlassModal
      eyebrow={`${meta.label} · ${isDevnet ? 'Solana Devnet' : 'Solana Mainnet'}`}
      onClose={onClose}
      showClose
      subtitle={item.subtitle ?? undefined}
      title={item.title}
      tone={item.ok ? 'accent' : 'danger'}
      visible
    >
      <View
        style={{
          backgroundColor: colors.surface2,
          borderColor: glass.edgeSubtle,
          borderRadius: 16,
          borderWidth: 1,
          gap: 10,
          padding: 14,
        }}
      >
        <DetailRow
          label="Status"
          value={item.ok ? 'Confirmed on-chain' : 'Reverted / Failed'}
          valueColor={item.ok ? colors.up : colors.dangerFg}
          icon={
            item.ok ? <CheckCircle2 color={colors.up} size={14} /> : <CircleAlert color={colors.dangerFg} size={14} />
          }
        />
        <DetailRow label="Network" value={isDevnet ? 'Solana Devnet' : 'Solana Mainnet'} />
        {item.tokenAmount ? <DetailRow label="Amount" value={item.tokenAmount} /> : null}
        {item.usd !== null ? <DetailRow label="Value" value={money(Math.abs(item.usd))} /> : null}
        <DetailRow label="Network fee" value={feeText} valueColor={colors.text} />
        <DetailRow
          label="Time"
          value={new Date(item.at).toLocaleString([], {
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            month: 'short',
          })}
        />
        {item.signature ? <DetailRow label="Signature" value={shortAddress(item.signature, 8, 8)} /> : null}
      </View>

      {item.signature ? (
        <PrimaryButton
          label={`View on Solscan (${isDevnet ? 'Devnet' : 'Mainnet'})`}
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
  value,
  valueColor = colors.text,
}: {
  icon?: React.ReactNode
  label: string
  value: string
  valueColor?: string
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'space-between' }}>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', flexShrink: 1, gap: 5 }}>
        {icon}
        <Text numberOfLines={1} style={[text.bodyStrong, tabular, { color: valueColor, fontSize: 13 }]}>
          {value}
        </Text>
      </View>
    </View>
  )
}
