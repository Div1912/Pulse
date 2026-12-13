import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { ShieldCheck, X } from 'lucide-react-native'
import { useState } from 'react'
import { ActivityIndicator, Alert, FlatList, Linking, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { $perpMode, setPerpMode } from '@/features/perps/perp-mode-store'
import { formatFunding, formatPerpPrice, signedPct } from '@/features/perps/perp-format'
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
  savePerpPrefs,
} from '@/features/perps/perps-api'
import { usePerpTx } from '@/features/perps/use-perp-tx'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { $practiceOn } from '@/features/practice/practice-store'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import type { PerpMarketView, PerpMode } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'
import { useMoney } from '@/shared/use-money'

const MODE_CHOICES: readonly Choice<PerpMode>[] = [
  { id: 'protect', label: 'Protect', value: 'protect' },
  { id: 'smart', label: 'Smart', value: 'smart' },
  { id: 'pro', label: 'Pro', value: 'pro' },
]

const MODE_NOTE: Record<PerpMode, string> = {
  pro: 'Up to the market’s own leverage, stop-loss optional, market or post-only limit orders. Fee budget is shown only. Funding alert at 2% of margin a day.',
  protect:
    'Isolated margin, up to 3x, a stop-loss on every position, market orders only. A fee budget stops new positions. Funding alert at 0.5% of margin a day.',
  smart:
    'Isolated margin, up to 10x, market or post-only limit orders. A fee budget warns before you sign. Funding alert at 1% of margin a day.',
}

const EXECUTION: readonly Choice<'market' | 'limit'>[] = [
  { id: 'market', label: 'Market', value: 'market' },
  { id: 'limit', label: 'Post-only limit', value: 'limit' },
]

function MarketRow({ m, onPress }: { m: PerpMarketView; onPress: () => void }) {
  const up = (m.change24hPct ?? 0) >= 0
  return (
    <AppPressable
      accessibilityLabel={`${m.symbol} perp`}
      onPress={onPress}
      style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60, paddingVertical: 6 }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>{`${m.symbol}-PERP`}</Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {`${m.maxLeverage}x max · funding ${formatFunding(m.fundingPerInterval, m.fundingIntervalHours)}`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{formatPerpPrice(m.markPrice)}</Text>
        <Text
          style={[
            text.caption,
            tabular,
            { color: m.change24hPct === null ? colors.textMuted : up ? colors.up : colors.down },
          ]}
        >
          {signedPct(m.change24hPct)}
        </Text>
      </View>
    </AppPressable>
  )
}

/** Perps hub: mode, your Phoenix account (or practice cash), open positions and every Phoenix market. */
export function PerpsFeature() {
  const router = useRouter()
  const session = useStore($session)
  const mode = useStore($perpMode)
  const practice = useStore($practiceOn)
  const money = useMoney()
  const queryClient = useQueryClient()
  const tx = usePerpTx()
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

  async function savePrefs(body: { execution?: 'market' | 'limit'; feeBudgetUsd?: number | null }) {
    if (!session) return
    try {
      await savePerpPrefs(session.token, body)
      void queryClient.invalidateQueries({ queryKey: ['perp-account'] })
    } catch (error) {
      Alert.alert('Couldn’t save', error instanceof ApiError ? error.message : 'Please try again.')
    }
  }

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
      <Text style={[text.body, { color: colors.textMuted }]}>
        Perpetual futures on Phoenix, a Solana order book. Your wallet signs every order and Pulse never holds your
        funds. Leverage can lose your whole margin.
      </Text>
      <GroupCard style={{ gap: 10 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <ShieldCheck color={colors.accent} size={18} />
          <Text style={[text.label, { color: colors.text }]}>Trading mode</Text>
        </View>
        <ChoiceChips choices={MODE_CHOICES} onChange={setPerpMode} value={mode} />
        <Text style={[text.caption, { color: colors.textMuted }]}>{MODE_NOTE[mode]}</Text>
      </GroupCard>
      {signedIn && !practice ? (
        <AppPressable
          accessibilityLabel="Open Shadow Trade"
          onPress={() => router.push(ROUTES.perpShadow)}
          style={{ backgroundColor: colors.surface, borderRadius: radius.group, gap: 4, padding: 16 }}
        >
          <Text style={[text.bodyStrong, { color: colors.text }]}>Shadow Trade</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Each perp order you place is compared with filling it at once, maker-first, or in two halves, on Phoenix’s
            recorded book and trades.
          </Text>
        </AppPressable>
      ) : null}

      {!signedIn ? (
        <GroupCard style={{ gap: 10 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Connect a wallet to trade perps</Text>
          <PrimaryButton label="Connect wallet" onPress={() => router.push(ROUTES.connect)} />
        </GroupCard>
      ) : practice ? (
        <GroupCard style={{ gap: 8 }}>
          <Text style={[text.label, { color: colors.textMuted }]}>Practice cash</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 26 }]}>
            {paper.data ? money(paper.data.cashUsd) : '—'}
          </Text>
          {(paper.data?.positions ?? []).map((p) => (
            <View key={p.id} style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 4, paddingTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.label, { color: colors.text }]}>
                  {`${p.side === 'long' ? 'Long' : 'Short'} ${p.symbol} ${p.leverage}x`}
                </Text>
                <Text style={[text.label, tabular, { color: (p.pnlUsd ?? 0) >= 0 ? colors.up : colors.down }]}>
                  {p.pnlUsd === null ? '—' : `${p.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(p.pnlUsd))}`}
                </Text>
              </View>
              <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                {`Entry ${formatPerpPrice(p.entry)} · now ${formatPerpPrice(p.markPrice)} · liquidation ${formatPerpPrice(p.liquidation)}`}
              </Text>
              <Text style={[text.caption, tabular, { color: colors.textFaint }]}>
                {`Funding ${p.fundingUsd >= 0 ? 'paid' : 'received'} ${money(Math.abs(p.fundingUsd))}${p.fundingGap ? ' · some hours had no Phoenix rate' : ''}`}
              </Text>
              <TextButton
                label="Close"
                onPress={() => void closePaper(p.id)}
                style={{ alignItems: 'flex-start', height: 36 }}
              />
            </View>
          ))}
          {(paper.data?.closed ?? []).slice(0, 3).map((c) => (
            <Text key={`${c.id}-${c.at}`} style={[text.caption, { color: colors.textFaint }]}>
              {`${c.symbol} ${c.side} closed (${c.reason.replace('_', ' ')}): ${c.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(c.pnlUsd))}`}
            </Text>
          ))}
        </GroupCard>
      ) : account.isPending ? (
        <GroupCard>
          <ActivityIndicator color={colors.accent} />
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
          <Text style={[text.bodyStrong, { color: colors.text }]}>Open your Phoenix account</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            One signature from your wallet creates your trading account on Phoenix. Your wallet pays the small Solana
            rent and network fee.
          </Text>
          <PrimaryButton
            label="Open account · sign in wallet"
            loading={tx.busy === 'Open account'}
            onPress={() => void tx.run('Open account', buildRegister, { register: true })}
          />
        </GroupCard>
      ) : (
        <GroupCard style={{ gap: 10 }}>
          <Text style={[text.label, { color: colors.textMuted }]}>Free USDC on Phoenix</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 26 }]}>
            {account.data.freeUsd === null ? '—' : money(account.data.freeUsd)}
          </Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {account.data.walletUsdc === null ? '' : `Wallet: ${account.data.walletUsdc.toFixed(2)} USDC`}
          </Text>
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
            <PrimaryButton
              disabled={!amountOk}
              label="Add"
              loading={tx.busy === 'Add USDC'}
              onPress={() => void tx.run('Add USDC', (t) => buildDeposit(t, usd)).then((r) => r && setAmount(''))}
              style={{ flex: 1 }}
            />
            <SecondaryButton
              disabled={!amountOk || tx.busy !== null}
              label="Withdraw"
              onPress={() => void tx.run('Withdraw USDC', (t) => buildWithdraw(t, usd)).then((r) => r && setAmount(''))}
              style={{ flex: 1 }}
            />
          </View>
          <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 8, paddingTop: 10 }}>
            <Text style={[text.label, { color: colors.textMuted }]}>
              {`Phoenix fees this month ${money(account.data.feesThisMonthUsd)}${account.data.prefs.feeBudgetUsd === null ? '' : ` of ${money(account.data.prefs.feeBudgetUsd)} budget`}`}
            </Text>
            <ChoiceChips
              choices={[
                { id: 'off', label: 'No budget', value: null },
                ...account.data.prefs.budgets.map((b) => ({ id: String(b), label: `$${b}`, value: b })),
              ]}
              onChange={(feeBudgetUsd) => void savePrefs({ feeBudgetUsd })}
              value={account.data.prefs.feeBudgetUsd}
            />
            {mode === 'protect' ? null : (
              <>
                <Text style={[text.label, { color: colors.textMuted }]}>How new positions are placed</Text>
                <ChoiceChips
                  choices={EXECUTION}
                  onChange={(execution) => void savePrefs({ execution })}
                  value={account.data.prefs.execution}
                />
                <Text style={[text.caption, { color: colors.textFaint }]}>
                  Post-only limit rests at the best bid or ask and never pays the taker fee, but it may not fill.
                </Text>
              </>
            )}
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
                label={tx.busy === `Cancel ${o.symbol}` ? 'Cancelling…' : 'Cancel order · sign in wallet'}
                onPress={() => void tx.run(`Cancel ${o.symbol}`, (t) => buildCancel(t, o.symbol, o.subaccountIndex))}
                style={{ alignItems: 'flex-start', height: 36 }}
              />
            </View>
          ))}
          {account.data.positions.map((p) => (
            <View
              key={`${p.symbol}-${p.subaccountIndex}`}
              style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 4, paddingTop: 8 }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text
                  style={[text.label, { color: colors.text }]}
                >{`${p.side === 'long' ? 'Long' : 'Short'} ${p.symbol}`}</Text>
                <Text style={[text.label, tabular, { color: (p.pnlUsd ?? 0) >= 0 ? colors.up : colors.down }]}>
                  {p.pnlUsd === null ? '—' : `${p.pnlUsd >= 0 ? '+' : '−'}${money(Math.abs(p.pnlUsd))}`}
                </Text>
              </View>
              <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                {`${p.size} @ ${formatPerpPrice(p.entryPrice)} · now ${formatPerpPrice(p.markPrice)} · liquidation ${formatPerpPrice(p.liquidationPrice)}`}
              </Text>
              {p.funding ? (
                <Text style={[text.caption, tabular, { color: p.funding.alert ? colors.riskyFg : colors.textMuted }]}>
                  {`Funding ${p.funding.against ? 'costs you' : 'pays you'} about ${money(Math.abs(p.funding.dailyUsd))} a day${p.funding.alert ? ' · over your mode’s alert line' : ''}`}
                </Text>
              ) : null}
              {p.takeProfit !== null || p.stopLoss !== null ? (
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                  {`Take-profit ${formatPerpPrice(p.takeProfit)} · stop-loss ${formatPerpPrice(p.stopLoss)}`}
                </Text>
              ) : null}
              <TextButton
                label={tx.busy === `Close ${p.symbol}` ? 'Closing…' : 'Close position · sign in wallet'}
                onPress={() => void tx.run(`Close ${p.symbol}`, (t) => buildClose(t, p.symbol, p.subaccountIndex))}
                style={{ alignItems: 'flex-start', height: 36 }}
              />
            </View>
          ))}
        </GroupCard>
      )}
      <Text style={[text.label, { color: colors.textMuted, marginTop: 4 }]}>Markets on Phoenix</Text>
    </View>
  )

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Perps</Text>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>
      <PracticeBanner />
      <FlatList
        data={markets.data?.markets ?? []}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(m) => m.symbol}
        ListEmptyComponent={
          markets.isPending ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {markets.error instanceof ApiError ? markets.error.message : 'No Phoenix markets right now.'}
            </Text>
          )
        }
        ListFooterComponent={
          <TextButton
            label="Market data by Phoenix · phoenix.trade"
            onPress={() => void Linking.openURL('https://phoenix.trade')}
          />
        }
        ListHeaderComponent={header}
        renderItem={({ item }) => <MarketRow m={item} onPress={() => router.push(ROUTES.perp(item.symbol))} />}
        showsVerticalScrollIndicator={false}
      />
    </Screen>
  )
}
