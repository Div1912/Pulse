import { useStore } from '@nanostores/react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ChevronLeft } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Alert, Linking, ScrollView, Text, TextInput, View } from 'react-native'

import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { $session } from '@/features/auth/session-store'
import { $perpMode, setPerpMode } from '@/features/perps/perp-mode-store'
import { liveMark, usePhoenixLive } from '@/features/perps/phoenix-live'
import { formatFunding, formatPerpPrice, signedPct } from '@/features/perps/perp-format'
import {
  buildOpen,
  fetchPerpCandles,
  fetchPerpMarkets,
  openPracticePerp,
  previewRisk,
  submitPerp,
  type OpenRequest,
  type RiskOpenRequest,
} from '@/features/perps/perps-api'
import { PerpBookCard } from '@/features/perps/ui/perp-book-card'
import { RISK_DISCLAIMER, RiskFirstForm, RiskPlanRows } from '@/features/perps/ui/risk-first-form'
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
type Sizing = 'risk' | 'manual'
const SIZINGS: readonly Choice<Sizing>[] = [
  { id: 'risk', label: 'Risk-first', value: 'risk' },
  { id: 'manual', label: 'Manual', value: 'manual' },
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
  | { kind: 'review'; quote: PerpOpenQuote; note: string | null }
  | { kind: 'sending'; quote: PerpOpenQuote; note: string | null }
  | { kind: 'done'; quote: PerpOpenQuote | null; signature: string | null; ok: boolean; message: string | null }

const hasExpired = (quote: PerpOpenQuote) => Date.now() > quote.expiresAt

/** The chip list, plus one for a value that came over from the other way of ordering and is not a preset. */
function withCustom(choices: readonly Choice<number | null>[], value: number | null): readonly Choice<number | null>[] {
  if (value === null || choices.some((c) => c.value === value)) return choices
  return [...choices, { id: `custom-${value}`, label: `${value}%`, value }]
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

/** A positive number from text, null when empty, NaN when it is not a usable number. */
const positive = (t: string): number | null => {
  if (t.trim() === '') return null
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? n : Number.NaN
}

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
  // Risk-first and Manual share the side, the mode, and the stop and target distances, so switching keeps them.
  const [sizing, setSizing] = useState<Sizing>('risk')
  const [plannedLoss, setPlannedLoss] = useState('5')
  const [stopText, setStopText] = useState('5')
  const [targetText, setTargetText] = useState('10')
  const [maxMargin, setMaxMargin] = useState('')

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

  const lossNum = positive(plannedLoss)
  const stopNum = positive(stopText)
  const targetNum = positive(targetText)
  const maxMarginNum = positive(maxMargin)
  const riskValid =
    lossNum !== null &&
    !Number.isNaN(lossNum) &&
    stopNum !== null &&
    !Number.isNaN(stopNum) &&
    !Number.isNaN(targetNum) &&
    !Number.isNaN(maxMarginNum)
  const riskRequest = (): RiskOpenRequest => ({
    maxMarginUsd: maxMarginNum,
    mode,
    plannedLossUsd: lossNum ?? 0,
    side,
    sizing: 'risk',
    stopPct: stopNum ?? 0,
    symbol: m?.symbol ?? String(symbol),
    targetPct: targetNum,
  })
  const riskKey =
    riskValid && session && m && phase.kind === 'edit' ? JSON.stringify({ ...riskRequest(), practice }) : null
  const debouncedKey = useDebounced(riskKey, 350)
  const preview = useQuery({
    enabled: sizing === 'risk' && phase.kind === 'edit' && debouncedKey !== null && Boolean(session),
    placeholderData: keepPreviousData,
    queryFn: () => previewRisk(session!.token, JSON.parse(debouncedKey!)),
    queryKey: ['perp-risk-preview', debouncedKey],
    refetchInterval: 6_000,
    retry: false,
  })
  // While the inputs change the last result stays on screen, dimmed, and Review waits for the new one.
  const previewData = riskKey !== null ? preview.data : undefined
  const previewBusy = riskKey !== null && (riskKey !== debouncedKey || preview.isFetching)

  // Stop and target distances are one value for both ways of ordering; the text fields and the chips show it.
  const changeStop = (v: number | null) => {
    setStopPct(v)
    if (v !== null) setStopText(String(v))
  }
  const changeTake = (v: number | null) => {
    setTakePct(v)
    setTargetText(v === null ? '' : String(v))
  }
  const changeStopText = (t: string) => {
    setStopText(t)
    const n = positive(t)
    setStopPct(n === null || Number.isNaN(n) ? null : n)
  }
  const changeTargetText = (t: string) => {
    setTargetText(t)
    const n = positive(t)
    setTakePct(n === null || Number.isNaN(n) ? null : n)
  }

  /** Moves valid inputs across, so nothing the person typed is lost and the preview recalculates on the new basis. */
  function switchSizing(next: Sizing) {
    if (next === sizing) return
    if (next === 'manual') {
      const plan = previewData?.ok ? previewData.plan : null
      if (plan) {
        const l = LEVERAGES.find((x) => x >= plan.leverage && x <= cap)
        if (l) {
          setLeverage(l)
          setMargin(String(Math.ceil((plan.notionalUsd / l) * 100) / 100))
        }
      }
    } else if (Number.isFinite(marginUsd) && marginUsd > 0 && stopPct !== null) {
      const loss = Math.round(marginUsd * lev * (stopPct / 100) * 100) / 100
      if (loss >= 0.5) setPlannedLoss(String(loss))
    }
    setSizing(next)
  }

  const request = (): OpenRequest => ({
    leverage: lev,
    marginUsd,
    mode,
    side,
    stopLoss,
    symbol: m?.symbol ?? String(symbol),
    takeProfit,
  })

  /** A short note when the order that was built differs from the preview on screen, so no change is silent. */
  function changedSincePreview(quote: PerpOpenQuote): string | null {
    const before = previewData?.ok ? previewData.plan : null
    const after = quote.risk
    if (!before || !after) return null
    const sizeMoved = Math.abs(after.notionalUsd - before.notionalUsd) / before.notionalUsd > 0.01
    if (!sizeMoved && after.stopLoss === before.stopLoss) return null
    return `Prices moved since the preview, so Pulse recalculated: position ${money(before.notionalUsd)} → ${money(after.notionalUsd)}, stop loss ${formatPerpPrice(after.stopLoss)}.`
  }

  async function review() {
    if (!session || !m) return
    setLoading(true)
    try {
      const risk = sizing === 'risk'
      if (risk && !riskValid) return
      if (practice) {
        await openPracticePerp(session.token, risk ? riskRequest() : request())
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
      const quote = await buildOpen(session.token, risk ? riskRequest() : request())
      setPhase({ kind: 'review', note: risk ? changedSincePreview(quote) : null, quote })
    } catch (error) {
      Alert.alert('Can’t place this order', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setLoading(false)
    }
  }

  async function sign(quote: PerpOpenQuote) {
    if (!session) return
    if (hasExpired(quote)) {
      Alert.alert('This summary expired', 'Prices move. Review the order again.')
      return setPhase({ kind: 'edit' })
    }
    const note = phase.kind === 'review' || phase.kind === 'sending' ? phase.note : null
    setPhase({ kind: 'sending', note, quote })
    try {
      if (quote.risk) {
        // Prices move while a person reads. Before the wallet is asked to sign, check the sizing against fresh
        // prices; when the entry has moved too far, rebuild the order and show it again instead of signing stale numbers.
        const fresh = await previewRisk(session.token, {
          ...riskRequest(),
          compareTo: { entryPrice: quote.risk.entryPrice },
          practice: false,
        })
        if (!fresh.ok || fresh.drifted) {
          const rebuilt = await buildOpen(session.token, riskRequest())
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
          return setPhase({
            kind: 'review',
            note: 'Prices moved while you were reviewing, so Pulse recalculated the order. Check the new numbers, then sign.',
            quote: rebuilt,
          })
        }
      }
      const signed = await signOrderTransaction(quote.transaction, signTransactions)
      const result = await submitPerp(session.token, { requestId: quote.requestId, signedTransaction: signed })
      if (result.status === 'success') {
        notifyLocalTransaction({
          actionLabel: 'View position',
          body: `${quote.side === 'long' ? 'Long' : 'Short'} ${quote.symbol} ${quote.leverage}x position opened with $${quote.marginUsd.toFixed(2)} margin on Phoenix.`,
          id: result.signature,
          mint: 'PERPS',
          screen: 'perps',
          symbol: quote.symbol,
          title: `${quote.side === 'long' ? 'Long' : 'Short'} ${quote.symbol} confirmed`,
        })
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      }
      void queryClient.invalidateQueries({ queryKey: ['perp-account'] })
      void queryClient.invalidateQueries({ queryKey: ['alerts'] })
      setPhase({
        kind: 'done',
        message: result.message,
        ok: result.status === 'success',
        quote,
        signature: result.signature,
      })
    } catch (error) {
      if (isWalletCancel(error)) return setPhase({ kind: 'review', note, quote })
      Alert.alert('Couldn’t send the order', error instanceof ApiError ? error.message : 'Please try again.')
      setPhase({ kind: 'review', note, quote })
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
          {phase.note ? (
            <View style={{ backgroundColor: colors.riskyBg, borderRadius: radius.card, padding: 12 }}>
              <Text style={[text.caption, { color: colors.riskyFg }]}>{phase.note}</Text>
            </View>
          ) : null}
          {q.risk ? (
            <GroupCard style={{ gap: 2 }}>
              <Text style={[text.label, { color: colors.textMuted, marginBottom: 6 }]}>Your plan</Text>
              <RiskPlanRows plan={q.risk} />
            </GroupCard>
          ) : null}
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
            <Row label="Take profit" value={formatPerpPrice(q.takeProfit)} />
            <Row label="Stop loss" value={formatPerpPrice(q.stopLoss)} />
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
            {q.risk
              ? `${RISK_DISCLAIMER} Isolated margin: this position uses $${q.marginUsd.toFixed(2)} of margin. Positive funding means longs pay shorts every interval. Not financial advice.`
              : `Isolated margin: only this $${q.marginUsd.toFixed(2)} is at risk. Positive funding means longs pay shorts every interval. Not financial advice.`}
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
  const stopChoices = withCustom(STOPS, stopPct)
  const takeChoices = withCustom(TAKES, takePct)
  const canReview =
    sizing === 'risk'
      ? riskValid && previewData?.ok === true && !previewBusy
      : okMargin && !(stopRequired && stopLoss === null)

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
        {m.fundingPerInterval !== null && m.fundingIntervalHours > 0
          ? (() => {
              const estNotional =
                sizing === 'risk' && previewData?.ok ? previewData.plan.notionalUsd : okMargin ? marginUsd * lev : 0
              if (!(estNotional > 0)) return null
              const signedRate = side === 'long' ? m.fundingPerInterval : -m.fundingPerInterval
              const cost8h = estNotional * signedRate * (8 / m.fundingIntervalHours)
              return (
                <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                  {cost8h >= 0
                    ? `Holding 8h costs ≈ ${money(Math.abs(cost8h))} (estimate)`
                    : `Holding 8h receives ≈ ${money(Math.abs(cost8h))} (estimate)`}
                </Text>
              )
            })()
          : null}

        <PerpBookCard symbol={m.symbol} />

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

        <ChoiceChips choices={SIZINGS} onChange={switchSizing} value={sizing} />

        {sizing === 'risk' ? (
          <>
            <GroupCard style={{ gap: 10 }}>
              <Text style={[text.label, { color: colors.textMuted }]}>Mode</Text>
              <ChoiceChips choices={MODES} onChange={setPerpMode} value={mode} />
              <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                {`${data?.modes[mode].label ?? ''} allows up to ${cap}x leverage on this market.`}
              </Text>
            </GroupCard>
            <RiskFirstForm
              loading={previewBusy}
              maxMargin={maxMargin}
              onMaxMargin={setMaxMargin}
              onPlannedLoss={setPlannedLoss}
              onStopText={changeStopText}
              onTargetText={changeTargetText}
              onUseLoss={(usd) => setPlannedLoss(String(usd))}
              plannedLoss={plannedLoss}
              preview={previewData}
              stopRequired={stopRequired}
              stopText={stopText}
              targetText={targetText}
            />
          </>
        ) : (
          <>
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
              >{`Stop loss${stopRequired ? ' · required in Protect' : ''}`}</Text>
              <ChoiceChips choices={stopChoices} onChange={changeStop} value={stopPct} />
              <Text style={[text.label, { color: colors.textMuted }]}>Take profit</Text>
              <ChoiceChips choices={takeChoices} onChange={changeTake} value={takePct} />
              <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                {`Stop at ${formatPerpPrice(stopLoss)} · take profit at ${formatPerpPrice(takeProfit)}`}
              </Text>
            </GroupCard>
          </>
        )}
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
