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
import { $practiceOn } from '@/features/practice/practice-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { PerpMarketView } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

/** One line of small label-over-value columns. */
function Stats({ items }: { items: [string, string][] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 16 }}>
      {items.map(([label, value]) => (
        <View key={label} style={{ gap: 1 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>{label}</Text>
          <Text style={[text.caption, tabular, { color: colors.text }]}>{value}</Text>
        </View>
      ))}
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
        <GroupCard style={{ gap: 8 }}>
          <Text style={[text.label, { color: colors.textMuted }]}>Practice cash</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 26 }]}>
            {paper.data ? money(paper.data.cashUsd) : '—'}
          </Text>
          {(paper.data?.positions ?? []).map((p) => (
            <View key={p.id} style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>
                  {`${p.side === 'long' ? 'Long' : 'Short'} ${p.symbol} ${p.leverage}x`}
                </Text>
                <Text style={[text.bodyStrong, tabular, { color: (p.pnlUsd ?? 0) >= 0 ? colors.up : colors.down }]}>
                  {p.pnlUsd === null ? '—' : `${p.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(p.pnlUsd))}`}
                </Text>
              </View>
              <Stats
                items={[
                  ['Entry', formatPerpPrice(p.entry)],
                  ['Now', formatPerpPrice(liveMark(live, p.symbol, p.markPrice ?? 0).mark || p.markPrice)],
                  ['Liq.', formatPerpPrice(p.liquidation)],
                ]}
              />
              {p.fundingUsd !== 0 ? (
                <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                  {`Funding ${p.fundingUsd >= 0 ? 'paid' : 'received'} ${money(Math.abs(p.fundingUsd))}${p.fundingGap ? ' · some hours had no rate' : ''}`}
                </Text>
              ) : null}
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <TextButton
                  label="Close"
                  onPress={() => void closePaper(p.id)}
                  style={{ alignItems: 'flex-start', height: 36 }}
                />
                <WatchTogglePill kind="practice_perp" targetId={p.id} />
              </View>
            </View>
          ))}
          {(paper.data?.closed ?? []).slice(0, 3).map((c) => (
            <Text key={`${c.id}-${c.at}`} style={[text.caption, { color: colors.textFaint }]}>
              {`${c.symbol} ${c.side} closed (${c.reason.replace('_', ' ')}): ${c.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(c.pnlUsd))}`}
            </Text>
          ))}
        </GroupCard>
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
        <GroupCard style={{ gap: 10 }}>
          <Text style={[text.label, { color: colors.textMuted }]}>Free USDC on Phoenix</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 26 }]}>
            {account.data.freeUsd === null ? '—' : money(account.data.freeUsd)}
          </Text>
          {account.data.walletUsdc === null ? null : (
            <Text
              style={[text.micro, { color: colors.textFaint }]}
            >{`Wallet ${account.data.walletUsdc.toFixed(2)} USDC`}</Text>
          )}
          <TextInput
            accessibilityLabel="USDC amount"
            keyboardType="decimal-pad"
            onChangeText={setAmount}
            placeholder="Amount in USDC"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              {
                backgroundColor: colors.surface2,
                borderRadius: radius.button,
                color: colors.text,
                height: 46,
                paddingHorizontal: 14,
              },
            ]}
            value={amount}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                disabled={!amountOk}
                label="Add"
                loading={tx.busy === 'Add USDC'}
                onPress={() => void tx.run('Add USDC', (t) => buildDeposit(t, usd)).then((r) => r && setAmount(''))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <SecondaryButton
                disabled={!amountOk || tx.busy !== null}
                label="Withdraw"
                onPress={() =>
                  void tx.run('Withdraw USDC', (t) => buildWithdraw(t, usd)).then((r) => r && setAmount(''))
                }
              />
            </View>
          </View>
          {account.data.orders.map((o) => (
            <View
              key={`${o.symbol}-${o.subaccountIndex}-${o.priceUsd}`}
              style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 2, paddingTop: 8 }}
            >
              <Text style={[text.label, { color: colors.text }]}>
                {`Limit ${o.side} ${o.symbol} · ${o.size} at ${formatPerpPrice(o.priceUsd)}`}
              </Text>
              <TextButton
                label={tx.busy === `Cancel ${o.symbol}` ? 'Cancelling…' : 'Cancel order'}
                onPress={() => void tx.run(`Cancel ${o.symbol}`, (t) => buildCancel(t, o.symbol, o.subaccountIndex))}
                style={{ alignItems: 'flex-start', height: 36 }}
              />
            </View>
          ))}
          {account.data.positions.map((p) => (
            <View
              key={`${p.symbol}-${p.subaccountIndex}`}
              style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 10 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text
                  style={[text.bodyStrong, { color: colors.text }]}
                >{`${p.side === 'long' ? 'Long' : 'Short'} ${p.symbol}`}</Text>
                <Text style={[text.bodyStrong, tabular, { color: (p.pnlUsd ?? 0) >= 0 ? colors.up : colors.down }]}>
                  {p.pnlUsd === null ? '—' : `${p.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(p.pnlUsd))}`}
                </Text>
              </View>
              <Stats
                items={[
                  ['Entry', formatPerpPrice(p.entryPrice)],
                  ['Now', formatPerpPrice(liveMark(live, p.symbol, p.markPrice ?? 0).mark || p.markPrice)],
                  ['Liq.', formatPerpPrice(p.liquidationPrice)],
                ]}
              />
              {p.takeProfit !== null || p.stopLoss !== null ? (
                <Stats
                  items={[
                    ['Take profit', formatPerpPrice(p.takeProfit)],
                    ['Stop loss', formatPerpPrice(p.stopLoss)],
                  ]}
                />
              ) : null}
              {p.fundingEstimate ? (
                <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                  {p.fundingEstimate.direction === 'receive'
                    ? `Holding 8h receives ≈ ${money(Math.abs(p.fundingEstimate.cost8hUsd))} (estimate · 24h ${p.fundingEstimate.rate24hPct.toFixed(3)}%)`
                    : `Holding 8h costs ≈ ${money(Math.abs(p.fundingEstimate.cost8hUsd))} (estimate · 24h ${p.fundingEstimate.rate24hPct.toFixed(3)}%)`}
                </Text>
              ) : null}
              {p.funding?.alert ? (
                <Text style={[text.micro, tabular, { color: colors.riskyFg }]}>
                  {`Funding ${p.funding.against ? 'costs' : 'pays'} about ${money(Math.abs(p.funding.dailyUsd))} a day · over your alert line`}
                </Text>
              ) : null}
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <TextButton
                  label={tx.busy === `Close ${p.symbol}` ? 'Closing…' : 'Close position'}
                  onPress={() => void tx.run(`Close ${p.symbol}`, (t) => buildClose(t, p.symbol, p.subaccountIndex))}
                  style={{ alignItems: 'flex-start', height: 36 }}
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
