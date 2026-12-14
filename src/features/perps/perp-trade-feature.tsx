import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ChevronLeft } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, Linking, ScrollView, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { $perpMode, setPerpMode } from '@/features/perps/perp-mode-store'
import { liveMark, usePhoenixLive } from '@/features/perps/phoenix-live'
import { formatFunding, formatPerpPrice, signedPct } from '@/features/perps/perp-format'
import {
  buildOpen,
  fetchPerpCandles,
  fetchPerpMarkets,
  openPracticePerp,
  submitPerp,
  type OpenRequest,
} from '@/features/perps/perps-api'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { $practiceOn } from '@/features/practice/practice-store'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import type { ChartRange, PerpMode, PerpOpenQuote, PerpSide } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { TokenChart } from '@/features/token/ui/token-ui-chart'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

const LEVERAGES = [1, 2, 3, 5, 10, 20, 50]
const MODES: readonly Choice<PerpMode>[] = [
  { id: 'protect', label: 'Protect', value: 'protect' },
  { id: 'smart', label: 'Smart', value: 'smart' },
  { id: 'pro', label: 'Pro', value: 'pro' },
]
const STOPS: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  { id: '2', label: '2%', value: 2 },
  { id: '5', label: '5%', value: 5 },
  { id: '10', label: '10%', value: 10 },
]
const TAKES: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  { id: '5', label: '5%', value: 5 },
  { id: '10', label: '10%', value: 10 },
  { id: '20', label: '20%', value: 20 },
]

type Phase =
  | { kind: 'edit' }
  | { kind: 'review'; quote: PerpOpenQuote }
  | { kind: 'sending'; quote: PerpOpenQuote }
  | { kind: 'done'; quote: PerpOpenQuote | null; signature: string | null; ok: boolean; message: string | null }

function Row({ label, value, tone }: { label: string; tone?: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 30 }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.body, tabular, { color: tone ?? colors.text }]}>{value}</Text>
    </View>
  )
}

/** Long or short one Phoenix market: margin, leverage and exits, a full summary, then the wallet signs. */
export function PerpTradeFeature() {
  const router = useRouter()
  const { symbol } = useLocalSearchParams<{ symbol: string }>()
  const session = useStore($session)
  const mode = useStore($perpMode)
  const practice = useStore($practiceOn)
  const money = useMoney()
  const queryClient = useQueryClient()
  const { signTransactions } = useMobileWallet()
  const markets = useQuery({ queryFn: fetchPerpMarkets, queryKey: ['perp-markets'], refetchInterval: 30_000 })
  const live = usePhoenixLive()
  const [range, setRange] = useState<ChartRange>('1h')
  const [side, setSide] = useState<PerpSide>('long')
  const [margin, setMargin] = useState('20')
  const [leverage, setLeverage] = useState(2)
  const [stopPct, setStopPct] = useState<number | null>(5)
  const [takePct, setTakePct] = useState<number | null>(10)
  const [phase, setPhase] = useState<Phase>({ kind: 'edit' })
  const [loading, setLoading] = useState(false)

  const data = markets.data
  const m = data?.markets.find((x) => x.symbol.toLowerCase() === String(symbol).toLowerCase()) ?? null
  const chart = useQuery({
    enabled: Boolean(symbol),
    queryFn: () => fetchPerpCandles(String(symbol), range),
    queryKey: ['perp-candles', String(symbol).toLowerCase(), range],
    refetchInterval: 30_000,
  })
  const baseCloses = chart.data?.candles.map((c) => c[4]) ?? []
  const baseTimes = chart.data?.candles.map((c) => c[0]) ?? []
  const liveNow = m ? liveMark(live, m.symbol, m.markPrice) : null
  // The chart's last point follows the live price, so the line moves between candle refreshes.
  const closes = liveNow && baseCloses.length > 1 ? [...baseCloses.slice(0, -1), liveNow.mark] : baseCloses
  const times = baseTimes
  const openPx = chart.data?.candles[0]?.[1]
  const lastPx = closes[closes.length - 1]
  const rangeChange = openPx && lastPx !== undefined && openPx > 0 ? ((lastPx - openPx) / openPx) * 100 : null
  const chartColor = (rangeChange ?? 0) >= 0 ? colors.up : colors.down
  const chartEmpty = chart.isPending
    ? 'Loading chart…'
    : closes.length < 2
      ? 'No chart for this range right now.'
      : null
  const cap = m && data ? Math.min(data.modes[mode].maxLeverage ?? m.maxLeverage, m.maxLeverage) : 1
  const levChoices: Choice<number>[] = LEVERAGES.filter((l) => l <= cap).map((l) => ({
    id: String(l),
    label: `${l}x`,
    value: l,
  }))
  const lev = Math.min(leverage, cap)
  const marginUsd = Number(margin)
  const long = side === 'long'
  const now = liveNow
  const mark = now?.mark ?? 0
  const stopLoss = stopPct === null || !mark ? null : mark * (long ? 1 - stopPct / 100 : 1 + stopPct / 100)
  const takeProfit = takePct === null || !mark ? null : mark * (long ? 1 + takePct / 100 : 1 - takePct / 100)
  const stopRequired = data?.modes[mode].stopRequired ?? true
  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.perps))

  const request = (): OpenRequest => ({
    leverage: lev,
    marginUsd,
    mode,
    side,
    stopLoss,
    symbol: m?.symbol ?? String(symbol),
    takeProfit,
  })

  async function review() {
    if (!session || !m) return
    setLoading(true)
    try {
      if (practice) {
        await openPracticePerp(session.token, request())
        void queryClient.invalidateQueries({ queryKey: ['practice-perps'] })
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        setPhase({
          kind: 'done',
          message: 'Practice position opened. No real money moved.',
          ok: true,
          quote: null,
          signature: null,
        })
        return
      }
      setPhase({ kind: 'review', quote: await buildOpen(session.token, request()) })
    } catch (error) {
      Alert.alert('Can’t place this order', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function sign(quote: PerpOpenQuote) {
    if (!session) return
    if (Date.now() > quote.expiresAt) {
      Alert.alert('This summary expired', 'Prices move. Review the order again.')
      return setPhase({ kind: 'edit' })
    }
    setPhase({ kind: 'sending', quote })
    try {
      const signed = await signOrderTransaction(quote.transaction, signTransactions)
      const result = await submitPerp(session.token, { requestId: quote.requestId, signedTransaction: signed })
      if (result.status === 'success') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      void queryClient.invalidateQueries({ queryKey: ['perp-account'] })
      setPhase({
        kind: 'done',
        message: result.message,
        ok: result.status === 'success',
        quote,
        signature: result.signature,
      })
    } catch (error) {
      if (isWalletCancel(error)) return setPhase({ kind: 'review', quote })
      Alert.alert('Couldn’t send the order', error instanceof ApiError ? error.message : 'Please try again.')
      setPhase({ kind: 'review', quote })
    }
  }

  function confirm(quote: PerpOpenQuote) {
    if (!quote.secondConfirm) return void sign(quote)
    Alert.alert(
      `${quote.leverage}x leverage`,
      `A ${(100 / quote.leverage).toFixed(0)}% move against you can wipe out most of your $${quote.marginUsd.toFixed(2)} margin. Continue?`,
      [
        { style: 'cancel', text: 'Go back' },
        { onPress: () => void sign(quote), style: 'destructive', text: 'Yes, sign' },
      ],
    )
  }

  const Header = (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, minHeight: 56 }}>
      <AppPressable
        accessibilityLabel="Back"
        onPress={back}
        style={{ height: 44, justifyContent: 'center', width: 40 }}
      >
        <ChevronLeft color={colors.text} size={24} />
      </AppPressable>
      <TokenAvatar imageUrl={m?.imageUrl ?? null} size={32} symbol={String(m?.symbol ?? symbol)} />
      <Text
        style={[text.headline, { color: colors.text, marginLeft: 6 }]}
      >{`${practice ? 'Practice · ' : ''}${m?.symbol ?? symbol}-PERP`}</Text>
    </View>
  )

  if (!m) {
    return (
      <Screen>
        {Header}
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          {markets.isPending ? (
            <PulseLoader color={colors.accent} />
          ) : (
            <Text style={[text.body, { color: colors.textMuted }]}>Phoenix does not list this market right now.</Text>
          )}
        </View>
      </Screen>
    )
  }

  if (phase.kind === 'done') {
    return (
      <Screen>
        {Header}
        <View style={{ flex: 1, gap: 10, justifyContent: 'center' }}>
          <Text style={[text.title, { color: phase.ok ? colors.text : colors.dangerFg }]}>
            {phase.ok
              ? phase.quote?.execution === 'limit'
                ? 'Limit order placed'
                : 'Position opened'
              : 'The order did not go through'}
          </Text>
          {phase.message ? <Text style={[text.body, { color: colors.textMuted }]}>{phase.message}</Text> : null}
          {phase.signature ? (
            <TextButton
              label="View on Solscan"
              onPress={() => void Linking.openURL(`https://solscan.io/tx/${phase.signature}`)}
            />
          ) : null}
        </View>
        <PrimaryButton label="Done" onPress={() => router.replace(ROUTES.perps)} />
      </Screen>
    )
  }

  if (phase.kind === 'review' || phase.kind === 'sending') {
    const q = phase.quote
    return (
      <Screen>
        {Header}
        <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 16 }}>
          <Text style={[text.title, { color: colors.text }]}>
            {`${q.side === 'long' ? 'Long' : 'Short'} ${q.symbol} · ${q.leverage}x`}
          </Text>
          <GroupCard style={{ gap: 2 }}>
            <Row label="Your margin" value={money(q.marginUsd)} />
            <Row label="Position size" value={money(q.notionalUsd)} />
            <Row label="Price now" value={formatPerpPrice(q.markPrice)} />
            <Row
              label="Order type"
              value={
                q.execution === 'limit'
                  ? `Post-only limit at ${formatPerpPrice(q.limitPrice)}`
                  : 'Market, all or nothing'
              }
            />
            {q.worstPrice !== null ? <Row label="Worst fill price" value={formatPerpPrice(q.worstPrice)} /> : null}
            <Row label="Liquidation price" tone={colors.dangerFg} value={formatPerpPrice(q.liquidationPrice)} />
            <Row label="Take-profit" value={formatPerpPrice(q.takeProfit)} />
            <Row label="Stop-loss" value={formatPerpPrice(q.stopLoss)} />
            <Row
              label={q.execution === 'limit' ? 'Phoenix fee (maker)' : 'Phoenix fee (taker)'}
              value={money(q.feeUsd)}
            />
            <Row label="Funding" value={formatFunding(q.fundingPerInterval, q.fundingIntervalHours)} />
            <Row label="Pulse fee" value="$0.00" />
          </GroupCard>
          {q.feeBudgetWarning ? (
            <View style={{ backgroundColor: colors.riskyBg, borderRadius: radius.card, padding: 12 }}>
              <Text style={[text.caption, { color: colors.riskyFg }]}>{q.feeBudgetWarning}</Text>
            </View>
          ) : null}
          {q.execution === 'limit' ? (
            <Text style={[text.caption, { color: colors.textMuted }]}>
              The order rests on the book and only fills if the price comes to it. Cancel it from Perps any time.
            </Text>
          ) : q.shadowed ? (
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Shadow Trade recorded the order book now; its report is ready about 6 minutes after the order fills.
            </Text>
          ) : null}
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Isolated margin: only this ${q.marginUsd.toFixed(2)} is at risk. Positive funding means longs pay shorts
            every interval. Not financial advice.
          </Text>
        </ScrollView>
        <PrimaryButton
          label={q.secondConfirm ? 'Review leverage and sign' : 'Sign in wallet'}
          loading={phase.kind === 'sending'}
          onPress={() => confirm(q)}
        />
        <TextButton disabled={phase.kind === 'sending'} label="Edit order" onPress={() => setPhase({ kind: 'edit' })} />
      </Screen>
    )
  }

  const okMargin =
    Number.isFinite(marginUsd) && marginUsd >= (data?.minMarginUsd ?? 5) && marginUsd <= (data?.maxMarginUsd ?? 5000)
  const canReview = okMargin && !(stopRequired && stopLoss === null)

  return (
    <Screen>
      {Header}
      <PracticeBanner />
      <ScrollView contentContainerStyle={{ gap: 14, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 30 }]}>
            {formatPerpPrice(mark)}
          </Text>
          {rangeChange === null ? null : (
            <View
              style={{
                backgroundColor: chartColor + '26',
                borderRadius: radius.pill,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={[text.label, tabular, { color: chartColor }]}>{`${signedPct(rangeChange)} (${range})`}</Text>
            </View>
          )}
        </View>

        <TokenChart
          closes={closes}
          color={chartColor}
          empty={chartEmpty}
          onRange={setRange}
          range={range}
          times={times}
        />

        <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
          {`24h ${signedPct(now?.change24h ?? m.change24hPct)} · funding ${formatFunding(m.fundingPerInterval, m.fundingIntervalHours)}`}
        </Text>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {(['long', 'short'] as const).map((s) => (
            <AppPressable
              accessibilityState={{ selected: side === s }}
              key={s}
              onPress={() => setSide(s)}
              style={{
                alignItems: 'center',
                backgroundColor: side === s ? (s === 'long' ? colors.safeBg : colors.dangerBg) : colors.surface2,
                borderRadius: radius.button,
                height: 48,
                justifyContent: 'center',
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text
                style={[
                  text.label,
                  { color: side === s ? (s === 'long' ? colors.safeFg : colors.dangerFg) : colors.text },
                ]}
              >
                {s === 'long' ? 'Long · price up' : 'Short · price down'}
              </Text>
            </AppPressable>
          ))}
        </View>

        <GroupCard style={{ gap: 10 }}>
          <Text style={[text.label, { color: colors.textMuted }]}>Margin (USDC)</Text>
          <TextInput
            accessibilityLabel="Margin in USDC"
            keyboardType="decimal-pad"
            onChangeText={setMargin}
            style={[
              text.title,
              tabular,
              {
                backgroundColor: colors.surface2,
                borderRadius: radius.button,
                color: colors.text,
                height: 52,
                paddingHorizontal: 14,
              },
            ]}
            value={margin}
          />
          <ChoiceChips choices={MODES} onChange={setPerpMode} value={mode} />
          <Text style={[text.label, { color: colors.textMuted }]}>{`Leverage · up to ${cap}x`}</Text>
          <ChoiceChips choices={levChoices} onChange={setLeverage} value={lev} />
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            {okMargin
              ? `Position size ${money(marginUsd * lev)}`
              : `Margin between $${data?.minMarginUsd ?? 5} and $${data?.maxMarginUsd ?? 5000}`}
          </Text>
        </GroupCard>

        <GroupCard style={{ gap: 10 }}>
          <Text
            style={[text.label, { color: colors.textMuted }]}
          >{`Stop-loss${stopRequired ? ' · required in Protect' : ''}`}</Text>
          <ChoiceChips choices={STOPS} onChange={setStopPct} value={stopPct} />
          <Text style={[text.label, { color: colors.textMuted }]}>Take-profit</Text>
          <ChoiceChips choices={TAKES} onChange={setTakePct} value={takePct} />
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            {`Stop at ${formatPerpPrice(stopLoss)} · take profit at ${formatPerpPrice(takeProfit)}`}
          </Text>
        </GroupCard>
      </ScrollView>
      <PrimaryButton
        disabled={!canReview}
        label={practice ? 'Open practice position' : 'Review order'}
        loading={loading}
        onPress={() => void review()}
      />
    </Screen>
  )
}
