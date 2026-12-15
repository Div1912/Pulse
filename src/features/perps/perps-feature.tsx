import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ScanSearch, Swords, X } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, FlatList, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { $perpMode } from '@/features/perps/perp-mode-store'
import { formatPerpPrice, signedPct } from '@/features/perps/perp-format'
import {
  buildCancel,
  buildClose,
  buildDeposit,
  buildRegister,
  buildWithdraw,
  closePracticePerp,
  fetchPerpAccount,
  fetchPerpMarkets,
  fetchPracticePerps,
} from '@/features/perps/perps-api'
import { liveMark, usePhoenixLive, type LiveMark } from '@/features/perps/phoenix-live'
import { usePerpTx } from '@/features/perps/use-perp-tx'
import { WatchTogglePill } from '@/features/watch/watch-button'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { $practiceOn, setPracticeOn } from '@/features/practice/practice-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { PerpMarketView } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

/** Evenly spaced label-over-value metric strip. */
function Stats({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      {items.map(([label, value], i) => (
        <View key={label} style={{ alignItems: i === items.length - 1 ? 'flex-end' : 'flex-start', flex: 1, gap: 2 }}>
          <Text style={[text.micro, { color: colors.textFaint, fontSize: 10.5 }]}>{label}</Text>
          <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.text, fontFamily: fonts.medium }]}>
            {value}
          </Text>
        </View>
      ))}
    </View>
  )
}

function ActionPill({
  danger = false,
  disabled = false,
  label,
  onPress,
}: {
  danger?: boolean
  disabled?: boolean
  label: string
  onPress: () => void
}) {
  return (
    <AppPressable
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: danger ? colors.dangerBg : colors.surface2,
        borderColor: danger ? 'rgba(248,98,116,0.28)' : colors.hairline,
        borderRadius: radius.pill,
        borderWidth: 1,
        height: 32,
        justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
        paddingHorizontal: 14,
      }}
    >
      <Text
        style={[
          text.micro,
          { color: danger ? colors.dangerFg : colors.text, fontFamily: fonts.semibold, fontSize: 12 },
        ]}
      >
        {label}
      </Text>
    </AppPressable>
  )
}

function SideTag({ side }: { side: 'long' | 'short' }) {
  const long = side === 'long'
  return (
    <View
      style={{
        backgroundColor: long ? colors.safeBg : colors.dangerBg,
        borderRadius: 6,
        paddingHorizontal: 6,
        paddingVertical: 2,
      }}
    >
      <Text style={[text.micro, { color: long ? colors.up : colors.down, fontFamily: fonts.bold, fontSize: 10 }]}>
        {long ? 'LONG' : 'SHORT'}
      </Text>
    </View>
  )
}

function MarketRow({ live, m, onPress }: { live: Record<string, LiveMark>; m: PerpMarketView; onPress: () => void }) {
  const now = liveMark(live, m.symbol, m.markPrice)
  const change = now.change24h ?? m.change24hPct
  const up = (change ?? 0) >= 0
  return (
    <AppPressable
      accessibilityLabel={`${m.symbol} perp`}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderRadius: radius.card,
        flexDirection: 'row',
        gap: 12,
        minHeight: 64,
        paddingHorizontal: 14,
        paddingVertical: 10,
      }}
    >
      <TokenAvatar imageUrl={m.imageUrl} size={40} symbol={m.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>{m.symbol}</Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {`Perp · up to ${m.maxLeverage}x`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{formatPerpPrice(now.mark)}</Text>
        <View
          style={{
            backgroundColor: (change === null ? colors.textMuted : up ? colors.up : colors.down) + '26',
            borderRadius: radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 2,
          }}
        >
          <Text
            style={[text.micro, tabular, { color: change === null ? colors.textMuted : up ? colors.up : colors.down }]}
          >
            {signedPct(change)}
          </Text>
        </View>
      </View>
    </AppPressable>
  )
}

/** Perps hub: your perps balance (or practice cash), open positions and every Phoenix market with live prices. */
export function PerpsFeature() {
  const router = useRouter()
  const session = useStore($session)
  const mode = useStore($perpMode)
  const practice = useStore($practiceOn)
  const money = useMoney()
  const queryClient = useQueryClient()
  const tx = usePerpTx()
  const live = usePhoenixLive()
  const [amount, setAmount] = useState('')
  const [transferMode, setTransferMode] = useState<'deposit' | 'withdraw' | null>(null)
  const signedIn = session !== null && !session.user.local && isBackendConfigured

  const markets = useQuery({ queryFn: fetchPerpMarkets, queryKey: ['perp-markets'], refetchInterval: 20_000 })
  const account = useQuery({
    enabled: signedIn && !practice,
    queryFn: () => fetchPerpAccount(session?.token ?? '', mode),
    queryKey: ['perp-account', session?.user.wallet, mode],
    refetchInterval: 20_000,
  })
  const paper = useQuery({
    enabled: signedIn && practice,
    queryFn: () => fetchPracticePerps(session?.token ?? ''),
    queryKey: ['practice-perps', session?.user.wallet],
    refetchInterval: 20_000,
  })
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))
  const usd = Number(amount)
  const amountOk = Number.isFinite(usd) && usd >= 1

  async function closePaper(id: string) {
    if (!session) return
    try {
      queryClient.setQueryData(['practice-perps', session.user.wallet], await closePracticePerp(session.token, id))
    } catch (error) {
      Alert.alert('Couldn’t close it', error instanceof ApiError ? error.message : 'Please try again.')
    }
  }

  const header = (
    <View style={{ gap: 14, paddingBottom: 8 }}>
      {!signedIn ? (
        <GroupCard style={{ gap: 10 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Sign in to trade perps</Text>
          <PrimaryButton label="Sign up or sign in" onPress={() => router.push(ROUTES.start)} />
        </GroupCard>
      ) : practice ? (
        <View style={{ gap: 12 }}>
          <GroupCard style={{ gap: 6 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ gap: 2 }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Practice cash</Text>
                <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 28 }]}>
                  {paper.data ? money(paper.data.cashUsd) : '—'}
                </Text>
              </View>
              <ActionPill label="Exit practice" onPress={() => setPracticeOn(false)} />
            </View>
            {(() => {
              const openPositions = paper.data?.positions ?? []
              if (openPositions.length === 0) return null
              const totalPnl = openPositions.reduce((sum, p) => sum + (p.pnlUsd ?? 0), 0)
              return (
                <Text
                  style={[
                    text.micro,
                    tabular,
                    { color: totalPnl >= 0 ? colors.up : colors.down, fontFamily: fonts.medium },
                  ]}
                >
                  {`${openPositions.length} open · ${totalPnl >= 0 ? '+' : '−'}${money(Math.abs(totalPnl))} unrealized`}
                </Text>
              )
            })()}
          </GroupCard>

          {(paper.data?.positions ?? []).length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={[text.label, { color: colors.textMuted }]}>
                {`Open positions (${paper.data?.positions.length ?? 0})`}
              </Text>
              {(paper.data?.positions ?? []).map((p) => {
                const livePx = liveMark(live, p.symbol, p.markPrice ?? 0).mark || p.markPrice
                const roiPct = p.pnlUsd !== null && p.marginUsd > 0 ? (p.pnlUsd / p.marginUsd) * 100 : null
                const pnlPos = (p.pnlUsd ?? 0) >= 0
                return (
                  <GroupCard key={p.id} style={{ gap: 10 }}>
                    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 7 }}>
                        <SideTag side={p.side} />
                        <Text style={[text.bodyStrong, { color: colors.text }]}>{p.symbol}</Text>
                        <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{`${p.leverage}x`}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={[text.bodyStrong, tabular, { color: pnlPos ? colors.up : colors.down }]}>
                          {p.pnlUsd === null ? '—' : `${pnlPos ? '+' : '−'}${money(Math.abs(p.pnlUsd))}`}
                        </Text>
                        {roiPct !== null ? (
                          <Text
                            style={[text.micro, tabular, { color: pnlPos ? colors.up : colors.down, fontSize: 10.5 }]}
                          >
                            {`${roiPct >= 0 ? '+' : ''}${roiPct.toFixed(1)}%`}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <Stats
                      items={[
                        ['Entry', formatPerpPrice(p.entry)],
                        ['Mark', formatPerpPrice(livePx)],
                        ['Liq.', formatPerpPrice(p.liquidation)],
                        ['Margin', money(p.marginUsd)],
                      ]}
                    />

                    {p.takeProfit !== null || p.stopLoss !== null || p.fundingUsd !== 0 ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                        {p.takeProfit !== null ? (
                          <Text style={[text.micro, tabular, { color: colors.safeFg }]}>
                            {`TP ${formatPerpPrice(p.takeProfit)}`}
                          </Text>
                        ) : null}
                        {p.stopLoss !== null ? (
                          <Text style={[text.micro, tabular, { color: colors.dangerFg }]}>
                            {`SL ${formatPerpPrice(p.stopLoss)}`}
                          </Text>
                        ) : null}
                        {p.fundingUsd !== 0 ? (
                          <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                            {`Funding ${p.fundingUsd >= 0 ? '−' : '+'}${money(Math.abs(p.fundingUsd))}`}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View
                      style={{
                        alignItems: 'center',
                        borderTopColor: colors.hairline,
                        borderTopWidth: 1,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        paddingTop: 10,
                      }}
                    >
                      <ActionPill danger label="Close" onPress={() => void closePaper(p.id)} />
                      <WatchTogglePill kind="practice_perp" targetId={p.id} />
                    </View>
                  </GroupCard>
                )
              })}
            </View>
          ) : null}

          {(paper.data?.closed ?? []).length > 0 ? (
            <GroupCard style={{ gap: 6 }}>
              <Text style={[text.micro, { color: colors.textMuted }]}>Recent closed</Text>
              {(paper.data?.closed ?? []).slice(0, 3).map((c) => (
                <View
                  key={`${c.id}-${c.at}`}
                  style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}
                >
                  <Text style={[text.caption, { color: colors.textMuted }]}>
                    {`${c.symbol} ${c.side} · ${c.reason.replace('_', ' ')}`}
                  </Text>
                  <Text style={[text.caption, tabular, { color: c.pnlUsd >= 0 ? colors.up : colors.down }]}>
                    {`${c.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(c.pnlUsd))}`}
                  </Text>
                </View>
              ))}
            </GroupCard>
          ) : null}
        </View>
      ) : account.isPending ? (
        <GroupCard style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: 16 }}>
          <PulseLoader color={colors.accent} />
        </GroupCard>
      ) : account.isError ? (
        <GroupCard style={{ gap: 6 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Couldn’t reach Phoenix</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {account.error instanceof ApiError ? account.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void account.refetch()} />
        </GroupCard>
      ) : !account.data.registered ? (
        <GroupCard style={{ gap: 10 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Turn on perps trading</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Initial setup, right here in Pulse: needs about 0.02 SOL for Solana account rent and network fee. No other
            app needed. Perps run on Phoenix, on Solana.
          </Text>
          <PrimaryButton
            label="Turn on perps"
            loading={tx.busy === 'Turn on perps'}
            onPress={() => void tx.run('Turn on perps', buildRegister, { register: true })}
          />
        </GroupCard>
      ) : (
        <GroupCard style={{ gap: 12 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={[text.micro, { color: colors.textMuted }]}>Margin balance</Text>
              <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 28 }]}>
                {account.data.freeUsd === null ? '—' : money(account.data.freeUsd)}
              </Text>
              {account.data.walletUsdc !== null ? (
                <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                  {`Wallet ${account.data.walletUsdc.toFixed(2)} USDC`}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <AppPressable
                onPress={() => setTransferMode((m) => (m === 'deposit' ? null : 'deposit'))}
                style={{
                  backgroundColor: transferMode === 'deposit' ? colors.accent : colors.accentTint,
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text
                  style={[
                    text.micro,
                    { color: transferMode === 'deposit' ? colors.bg : colors.accent, fontFamily: fonts.semibold },
                  ]}
                >
                  Deposit
                </Text>
              </AppPressable>
              <AppPressable
                onPress={() => setTransferMode((m) => (m === 'withdraw' ? null : 'withdraw'))}
                style={{
                  backgroundColor: transferMode === 'withdraw' ? colors.surface2 : colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: 10,
                  borderWidth: 1,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                }}
              >
                <Text style={[text.micro, { color: colors.text, fontFamily: fonts.semibold }]}>Withdraw</Text>
              </AppPressable>
            </View>
          </View>

          {transferMode !== null ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                accessibilityLabel="USDC amount"
                keyboardType="decimal-pad"
                onChangeText={setAmount}
                placeholder="Amount (USDC)"
                placeholderTextColor={colors.textFaint}
                style={[
                  text.body,
                  tabular,
                  {
                    backgroundColor: colors.surface2,
                    borderColor: colors.hairline,
                    borderRadius: 12,
                    borderWidth: 1,
                    color: colors.text,
                    flex: 1,
                    height: 44,
                    paddingHorizontal: 12,
                  },
                ]}
                value={amount}
              />
              <AppPressable
                disabled={!amountOk || tx.busy !== null}
                onPress={() =>
                  void tx
                    .run(transferMode === 'deposit' ? 'Add USDC' : 'Withdraw USDC', (t) =>
                      transferMode === 'deposit' ? buildDeposit(t, usd) : buildWithdraw(t, usd),
                    )
                    .then((r) => {
                      if (r) {
                        setAmount('')
                        setTransferMode(null)
                      }
                    })
                }
                style={{
                  alignItems: 'center',
                  backgroundColor: amountOk ? colors.accent : colors.surface2,
                  borderRadius: 12,
                  height: 44,
                  justifyContent: 'center',
                  opacity: amountOk ? 1 : 0.5,
                  paddingHorizontal: 16,
                }}
              >
                <Text style={[text.label, { color: amountOk ? colors.bg : colors.textMuted }]}>
                  {tx.busy !== null ? '…' : transferMode === 'deposit' ? 'Add' : 'Send'}
                </Text>
              </AppPressable>
            </View>
          ) : null}
          {account.data.orders.map((o) => (
            <View
              key={`${o.symbol}-${o.subaccountIndex}-${o.priceUsd}`}
              style={{
                alignItems: 'center',
                borderTopColor: colors.hairline,
                borderTopWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: 10,
              }}
            >
              <View style={{ gap: 2 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                  <SideTag side={o.side} />
                  <Text style={[text.label, { color: colors.text }]}>{`Limit ${o.symbol}`}</Text>
                </View>
                <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                  {`${o.size} @ ${formatPerpPrice(o.priceUsd)}`}
                </Text>
              </View>
              <ActionPill
                danger
                disabled={tx.busy !== null}
                label={tx.busy === `Cancel ${o.symbol}` ? 'Cancelling…' : 'Cancel'}
                onPress={() => void tx.run(`Cancel ${o.symbol}`, (t) => buildCancel(t, o.symbol, o.subaccountIndex))}
              />
            </View>
          ))}
          {account.data.positions.map((p) => (
            <View
              key={`${p.symbol}-${p.subaccountIndex}`}
              style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 10, paddingTop: 12 }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 7 }}>
                  <SideTag side={p.side} />
                  <Text style={[text.bodyStrong, { color: colors.text }]}>{p.symbol}</Text>
                </View>
                <Text style={[text.bodyStrong, tabular, { color: (p.pnlUsd ?? 0) >= 0 ? colors.up : colors.down }]}>
                  {p.pnlUsd === null ? '—' : `${p.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(p.pnlUsd))}`}
                </Text>
              </View>
              <Stats
                items={[
                  ['Entry', formatPerpPrice(p.entryPrice)],
                  ['Mark', formatPerpPrice(liveMark(live, p.symbol, p.markPrice ?? 0).mark || p.markPrice)],
                  ['Liq.', formatPerpPrice(p.liquidationPrice)],
                ]}
              />
              {p.takeProfit !== null || p.stopLoss !== null ? (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  {p.takeProfit !== null ? (
                    <Text style={[text.micro, tabular, { color: colors.safeFg }]}>
                      {`TP ${formatPerpPrice(p.takeProfit)}`}
                    </Text>
                  ) : null}
                  {p.stopLoss !== null ? (
                    <Text style={[text.micro, tabular, { color: colors.dangerFg }]}>
                      {`SL ${formatPerpPrice(p.stopLoss)}`}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {p.fundingEstimate ? (
                <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                  {p.fundingEstimate.direction === 'receive'
                    ? `8h funding est. +${money(Math.abs(p.fundingEstimate.cost8hUsd))}`
                    : `8h funding est. −${money(Math.abs(p.fundingEstimate.cost8hUsd))}`}
                </Text>
              ) : null}
              {p.funding?.alert ? (
                <Text style={[text.micro, tabular, { color: colors.riskyFg }]}>
                  {`Funding ${p.funding.against ? 'costs' : 'pays'} ~${money(Math.abs(p.funding.dailyUsd))}/day`}
                </Text>
              ) : null}
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <ActionPill
                  danger
                  disabled={tx.busy !== null}
                  label={tx.busy === `Close ${p.symbol}` ? 'Closing…' : 'Close'}
                  onPress={() => void tx.run(`Close ${p.symbol}`, (t) => buildClose(t, p.symbol, p.subaccountIndex))}
                />
                <WatchTogglePill kind="perp" targetId={`${p.symbol}:${p.subaccountIndex}`} />
              </View>
            </View>
          ))}
        </GroupCard>
      )}
      <Text style={[text.label, { color: colors.textMuted, marginTop: 4 }]}>Markets</Text>
    </View>
  )

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Perps</Text>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <AppPressable
            accessibilityLabel="Open Trade Lens"
            onPress={() => router.push(ROUTES.lens)}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderRadius: radius.pill,
              flexDirection: 'row',
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 7,
            }}
          >
            <ScanSearch color={colors.accent} size={14} />
            <Text style={[text.micro, { color: colors.text }]}>Trade Lens</Text>
          </AppPressable>
          <AppPressable
            accessibilityLabel="Open Versus pair trading"
            onPress={() => router.push(ROUTES.versus)}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderRadius: radius.pill,
              flexDirection: 'row',
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 7,
            }}
          >
            <Swords color={colors.accent} size={14} />
            <Text style={[text.micro, { color: colors.text }]}>Versus</Text>
          </AppPressable>
          <AppPressable
            accessibilityLabel="Close"
            onPress={close}
            style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
          >
            <X color={colors.text} size={24} />
          </AppPressable>
        </View>
      </View>
      <PracticeBanner />
      <FlatList
        data={markets.data?.markets ?? []}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(m) => m.symbol}
        ListEmptyComponent={
          markets.isPending ? (
            <View style={{ alignItems: 'center', paddingVertical: 24 }}>
              <PulseLoader color={colors.accent} />
            </View>
          ) : (
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {markets.error instanceof ApiError ? markets.error.message : 'No Phoenix markets right now.'}
            </Text>
          )
        }
        ListFooterComponent={
          <View style={{ gap: 4, paddingTop: 8 }}>
            {signedIn && !practice ? (
              <TextButton
                label="Shadow Trade · how your fills compare"
                onPress={() => router.push(ROUTES.perpShadow)}
              />
            ) : null}
            <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
              Perps on Phoenix · leverage can lose your whole margin
            </Text>
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <MarketRow live={live} m={item} onPress={() => router.push(ROUTES.perp(item.symbol))} />
        )}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  )
}
