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
import { TokenChart, type ChartLevelLine } from '@/features/token/ui/token-ui-chart'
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
  const marketSymbol = m?.symbol ?? String(symbol ?? '')
  const chart = useQuery({
    enabled: Boolean(marketSymbol),
    queryFn: () => fetchPerpCandles(marketSymbol, range),
    queryKey: ['perp-candles', marketSymbol.toLowerCase(), range],
    refetchInterval: 30_000,
  })
  const rawCandles = chart.data?.candles ?? []
  const liveNow = m ? liveMark(live, m.symbol, m.markPrice) : null
  const liveCandles = (() => {
    if (rawCandles.length === 0) return rawCandles
    if (!liveNow || !(liveNow.mark > 0)) return rawCandles
    const last = rawCandles[rawCandles.length - 1]!
    const nextLast: [number, number, number, number, number, number] = [
      last[0],
      last[1],
      Math.max(last[2], liveNow.mark),
      Math.min(last[3], liveNow.mark),
      liveNow.mark,
      last[5],
    ]
    return [...rawCandles.slice(0, -1), nextLast]
  })()
  const closes = liveCandles.map((c) => c[4])
  const times = liveCandles.map((c) => c[0])
  const openPx = liveCandles[0]?.[1]
  const lastPx = closes[closes.length - 1]
  const rangeChange = openPx && lastPx !== undefined && openPx > 0 ? ((lastPx - openPx) / openPx) * 100 : null
  const chartColor = (rangeChange ?? 0) >= 0 ? colors.up : colors.down
  const chartEmpty = chart.isPending
    ? 'Loading candles…'
    : liveCandles.length < 2
      ? 'No candle data for this range right now.'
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

  const activeSl = sizing === 'risk' && previewData?.ok ? previewData.plan.stopLoss : stopLoss
  const activeTp = sizing === 'risk' && previewData?.ok ? previewData.plan.takeProfit : takeProfit
  const chartLevels: ChartLevelLine[] = []
  if (activeTp && activeTp > 0) chartLevels.push({ color: colors.up, id: 'tp', label: 'TP', priceUsd: activeTp })
  if (activeSl && activeSl > 0) chartLevels.push({ color: colors.down, id: 'sl', label: 'SL', priceUsd: activeSl })

  const estNotional =
    sizing === 'risk' && previewData?.ok ? previewData.plan.notionalUsd : okMargin ? marginUsd * lev : 0
  const estFunding8h =
    m.fundingPerInterval !== null && m.fundingIntervalHours > 0 && estNotional > 0
      ? estNotional * (side === 'long' ? m.fundingPerInterval : -m.fundingPerInterval) * (8 / m.fundingIntervalHours)
      : null
  const change24h = now?.change24h ?? m.change24hPct
  const changeUp = (change24h ?? 0) >= 0

  const cycleMode = () => {
    const order: PerpMode[] = ['protect', 'smart', 'pro']
    const next = order[(order.indexOf(mode) + 1) % order.length]!
    setPerpMode(next)
  }

  return (
    <Screen>
      {Header}
      <PracticeBanner />
      <ScrollView
        contentContainerStyle={{ gap: 14, paddingBottom: 20 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Clean frameless price header + single-line market metadata */}
        <View style={{ gap: 4 }}>
          <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: 10 }}>
            <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 30 }]}>
              {formatPerpPrice(mark)}
            </Text>
            <Text
              style={[text.label, tabular, { color: changeUp ? colors.up : colors.down, fontFamily: fonts.semibold }]}
            >
              {signedPct(change24h)}
            </Text>
          </View>
          <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
            {`Funding ${formatFunding(m.fundingPerInterval, m.fundingIntervalHours)} · Max ${cap}x${
              estFunding8h !== null ? ` · 8h est. ${estFunding8h >= 0 ? '−' : '+'}${money(Math.abs(estFunding8h))}` : ''
            }`}
          </Text>
        </View>

        {/* Full interactive Candlestick / Line chart with TP & SL lines */}
        <TokenChart
          candles={liveCandles}
          closes={closes}
          color={chartColor}
          empty={chartEmpty}
          levels={chartLevels}
          onRange={setRange}
          range={range}
          times={times}
        />

        {/* Sleek Long / Short Toggle (restrained tint, no neon clutter) */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
          }}
        >
          {(['long', 'short'] as const).map((s) => {
            const active = side === s
            const tint = s === 'long' ? colors.safeBg : colors.dangerBg
            const fg = s === 'long' ? colors.up : colors.down
            return (
              <AppPressable
                accessibilityState={{ selected: active }}
                key={s}
                onPress={() => setSide(s)}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? tint : 'transparent',
                  borderRadius: 9,
                  height: 38,
                  justifyContent: 'center',
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={[
                    text.label,
                    {
                      color: active ? fg : colors.textMuted,
                      fontFamily: active ? fonts.semibold : fonts.medium,
                      fontSize: 13.5,
                    },
                  ]}
                >
                  {s === 'long' ? 'Long' : 'Short'}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        {/* Clean underline Sizing tabs + single tap-to-cycle Mode pill */}
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', gap: 18 }}>
            {SIZINGS.map((item) => {
              const active = sizing === item.value
              return (
                <AppPressable
                  key={item.id}
                  onPress={() => switchSizing(item.value)}
                  style={{
                    borderBottomColor: active ? colors.text : 'transparent',
                    borderBottomWidth: 2,
                    paddingBottom: 6,
                  }}
                >
                  <Text
                    style={[
                      text.label,
                      {
                        color: active ? colors.text : colors.textFaint,
                        fontFamily: active ? fonts.semibold : fonts.medium,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </AppPressable>
              )
            })}
          </View>
          <AppPressable
            accessibilityLabel={`Switch risk mode, currently ${mode}`}
            onPress={cycleMode}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 8,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingVertical: 5,
            }}
          >
            <Text style={[text.micro, { color: colors.textMuted, fontFamily: fonts.medium }]}>
              {`${MODES.find((x) => x.value === mode)?.label ?? 'Protect'} · ${cap}x`}
            </Text>
          </AppPressable>
        </View>

        {sizing === 'risk' ? (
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
        ) : (
          <GroupCard style={{ gap: 12 }}>
            <View style={{ gap: 6 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Margin (USDC)</Text>
                <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                  {okMargin
                    ? `Notional ${money(marginUsd * lev)}`
                    : `$${data?.minMarginUsd ?? 5}–$${data?.maxMarginUsd ?? 5000}`}
                </Text>
              </View>
              <TextInput
                accessibilityLabel="Margin in USDC"
                keyboardType="decimal-pad"
                onChangeText={setMargin}
                style={[
                  text.title,
                  tabular,
                  {
                    backgroundColor: colors.surface2,
                    borderColor: colors.hairline,
                    borderRadius: 12,
                    borderWidth: 1,
                    color: colors.text,
                    height: 48,
                    paddingHorizontal: 14,
                  },
                ]}
                value={margin}
              />
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[text.micro, { color: colors.textMuted }]}>{`Leverage (up to ${cap}x)`}</Text>
              <ChoiceChips choices={levChoices} onChange={setLeverage} value={lev} />
            </View>

            <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 8, paddingTop: 10 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>
                  {`Stop loss${stopRequired ? ' · required' : ''}`}
                </Text>
                <Text style={[text.micro, tabular, { color: colors.down }]}>{formatPerpPrice(stopLoss)}</Text>
              </View>
              <ChoiceChips choices={stopChoices} onChange={changeStop} value={stopPct} />
              <View
                style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}
              >
                <Text style={[text.micro, { color: colors.textMuted }]}>Take profit</Text>
                <Text style={[text.micro, tabular, { color: colors.up }]}>{formatPerpPrice(takeProfit)}</Text>
              </View>
              <ChoiceChips choices={takeChoices} onChange={changeTake} value={takePct} />
            </View>
          </GroupCard>
        )}

        {/* Live L2 Order Book + Recent Fills */}
        <PerpBookCard symbol={m.symbol} />
      </ScrollView>
      <PrimaryButton
        disabled={!canReview}
        label={
          practice
            ? `Practice ${side === 'long' ? 'Long' : 'Short'} ${m.symbol}`
            : `Review ${side === 'long' ? 'Long' : 'Short'} ${m.symbol}`
        }
        loading={loading}
        onPress={() => void review()}
      />
    </Screen>
  )
}
