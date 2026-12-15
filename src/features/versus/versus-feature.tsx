import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  FlaskConical,
  Info,
  RotateCcw,
  ShieldCheck,
  Swords,
  Wallet,
  X,
} from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native'

import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { $session } from '@/features/auth/session-store'
import { buildDeposit, buildRegister, buildWithdraw, sendRegister, submitPerp } from '@/features/perps/perps-api'
import { requestKey, versusApi, VersusError, versusLiveApi, versusSandboxEnabled } from '@/features/versus/versus-api'
import {
  GuardRejectedView,
  ModeBanner,
  OpenPairView,
  ReviewPairView,
  type UnifiedOpenPair,
  type UnifiedQuote,
  type UnifiedRejected,
  type VersusMode,
} from '@/features/versus/ui/versus-screens'
import { VersusChart } from '@/features/versus/ui/versus-chart'
import { VersusTokenModal } from '@/features/versus/ui/versus-token-modal'
import { useWalletSigner } from '@/features/wallet/use-wallet-signer'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import type {
  VersusLiveQuote,
  VersusLiveReceipt,
  VersusMarketInfo,
  VersusQuote,
  VersusRange,
  VersusReceipt,
  VersusSymbol,
} from '@/shared/api/types'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const SANDBOX_SYMBOLS: VersusSymbol[] = ['SOL', 'ETH', 'BTC']
const LEVERAGES = [1, 2, 3, 5] as const
const SLIPPAGE_STEPS = [50, 100, -1] as const // -1 = tight Guard rejection test

const FALLBACK_MARKETS: VersusMarketInfo[] = [
  {
    assetId: 0,
    baseLotsDecimals: 2,
    change24hPct: null,
    imageUrl: null,
    markPrice: 150,
    maxLeverage: 5,
    minLotUsd: 1.5,
    name: 'Solana',
    symbol: 'SOL',
    takerFee: 0.00035,
    tickSize: 100,
  },
  {
    assetId: 1,
    baseLotsDecimals: 3,
    change24hPct: null,
    imageUrl: null,
    markPrice: 3000,
    maxLeverage: 5,
    minLotUsd: 3,
    name: 'Ethereum',
    symbol: 'ETH',
    takerFee: 0.00035,
    tickSize: 100,
  },
  {
    assetId: 2,
    baseLotsDecimals: 4,
    change24hPct: null,
    imageUrl: null,
    markPrice: 100_000,
    maxLeverage: 5,
    minLotUsd: 10,
    name: 'Bitcoin',
    symbol: 'BTC',
    takerFee: 0.00035,
    tickSize: 100,
  },
]

const fmtRatio = (v: number) => (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toFixed(5))
const fmtSignedPct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`
const messageOf = (e: unknown) => (e instanceof VersusError || e instanceof Error ? e.message : 'Something went wrong.')

function sandboxReceiptToRejected(r: VersusReceipt): UnifiedRejected {
  const isSpread = r.errorName === 'SpreadOutOfBound' || r.errorCode === 6066
  const ratioBound = r.intent.ratioBoundE9 / 1e9
  const explanation = isSpread
    ? `The executed ${r.intent.longSymbol} / ${r.intent.shortSymbol} ratio was ${r.executedRatio ? fmtRatio(r.executedRatio) : 'out of bounds'}, ${r.kind === 'open' ? 'above your approved maximum' : 'below your approved minimum'} of ${fmtRatio(ratioBound)}.`
    : r.errorName
      ? `${r.errorName}${r.errorCode ? ` (${r.errorCode})` : ''}. Both legs were reverted atomically.`
      : 'Execution failed inside the transaction and both legs were rolled back.'
  return {
    after: r.after.map((a) => ({ symbol: a.symbol, units: a.units })),
    badge: isSpread ? 'Ratio bound exceeded' : r.status === 'rejected' ? 'Guard rejected' : 'Second leg failed',
    before: r.before.map((b) => ({ symbol: b.symbol, units: b.units })),
    explanation,
    logs: r.logs,
    longSymbol: r.intent.longSymbol,
    shortSymbol: r.intent.shortSymbol,
    signature: r.signature,
    solscanUrl: null,
    title: 'Execution rejected',
  }
}

function liveReceiptToRejected(r: VersusLiveReceipt): UnifiedRejected {
  const isSpread = r.errorName === 'SpreadOutOfBound' || r.errorCode === 6066
  const explanation = isSpread
    ? `The executed ${r.longSymbol} / ${r.shortSymbol} ratio breached your approved Guard bound of ${fmtRatio(r.approvedRatioBound)}. Both legs and collateral transfers reverted atomically.`
    : (r.errorDetail ?? 'Transaction reverted on Solana before either leg could stick.')
  return {
    after: r.after,
    badge: isSpread ? 'Ratio bound exceeded' : r.status === 'rejected' ? 'Guard rejected' : 'Transaction reverted',
    before: r.before,
    explanation,
    logs: r.logs,
    longSymbol: r.longSymbol,
    shortSymbol: r.shortSymbol,
    signature: r.signature,
    solscanUrl: r.solscanUrl,
    title: 'Execution rejected',
  }
}

type ScreenStep = 'pick' | 'review' | 'open' | 'rejected'

export function VersusFeature({ tabbed = false }: { tabbed?: boolean } = {}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const session = useStore($session)
  const token = session?.token ?? null
  const signer = useWalletSigner()

  const liveMarketsQuery = useQuery({
    queryFn: versusLiveApi.markets,
    queryKey: ['versus', 'live', 'markets'],
    refetchInterval: 30_000,
    retry: 1,
  })
  const guardDeployed = liveMarketsQuery.data?.guardDeployed ?? false

  // Default to Live Mainnet (zero-deploy atomic Phoenix execution works immediately on Railway + Mainnet!).
  const [modeOverride, setModeOverride] = useState<VersusMode | null>(null)
  const mode: VersusMode = modeOverride ?? 'live'

  const [step, setStep] = useState<ScreenStep>('pick')
  const [chartTab, setChartTab] = useState<'ratio' | 'performance'>('ratio')
  const [range, setRange] = useState<VersusRange>('1d')
  const [longSym, setLongSym] = useState('SOL')
  const [shortSym, setShortSym] = useState('ETH')
  const [totalMarginText, setTotalMarginText] = useState('4')
  const [leverage, setLeverage] = useState<number>(2)
  const [slippageIdx, setSlippageIdx] = useState(0)
  const [pickerSide, setPickerSide] = useState<'long' | 'short' | null>(null)
  const [infoOpen, setInfoOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Active quotes & receipts
  const [sandboxQuote, setSandboxQuote] = useState<VersusQuote | null>(null)
  const [liveQuote, setLiveQuote] = useState<VersusLiveQuote | null>(null)
  const [lastSandboxReceipt, setLastSandboxReceipt] = useState<VersusReceipt | null>(null)
  const [rejected, setRejected] = useState<UnifiedRejected | null>(null)

  // Markets list (live markets include logos even when in sandbox!)
  const allMarkets = useMemo(() => {
    const live = liveMarketsQuery.data?.markets
    if (!live?.length) return FALLBACK_MARKETS
    return mode === 'sandbox' ? live.filter((m) => SANDBOX_SYMBOLS.includes(m.symbol as VersusSymbol)) : live
  }, [liveMarketsQuery.data?.markets, mode])

  const imageFor = (sym: string) =>
    liveMarketsQuery.data?.markets.find((m) => m.symbol.toUpperCase() === sym.toUpperCase())?.imageUrl ?? null

  // Live Phoenix ratio & performance chart (powers both Live and Sandbox charts!)
  const chartQuery = useQuery({
    queryFn: () => versusLiveApi.chart(longSym, shortSym, range),
    queryKey: ['versus', 'chart', longSym, shortSym, range],
    refetchInterval: 20_000,
    retry: 1,
  })

  // Sandbox session & state
  const sbSession = useQuery({
    enabled: mode === 'sandbox' && versusSandboxEnabled,
    queryFn: () => versusApi.session(token),
    queryKey: ['versus', 'sandbox', 'session', token],
    retry: false,
    staleTime: Infinity,
  })
  const sbId = sbSession.data?.sessionId ?? ''
  const sbState = useQuery({
    enabled: mode === 'sandbox' && sbId.length > 0,
    queryFn: () => versusApi.state(token, sbId),
    queryKey: ['versus', 'sandbox', 'state', sbId],
  })
  const sbView = sbState.data ?? sbSession.data

  // Live wallet state
  const liveStateQuery = useQuery({
    enabled: mode === 'live' && Boolean(token),
    queryFn: () => versusLiveApi.state(token!),
    queryKey: ['versus', 'live', 'state', token],
    refetchInterval: 15_000,
    retry: 1,
  })

  const refreshState = () => {
    if (mode === 'sandbox') void queryClient.invalidateQueries({ queryKey: ['versus', 'sandbox', 'state', sbId] })
    else void queryClient.invalidateQueries({ queryKey: ['versus', 'live', 'state', token] })
  }

  // ---- Mutations ----

  const registerPhoenix = useMutation({
    mutationFn: async () => {
      if (!token) throw new Error('Sign in with your wallet first.')
      const built = await buildRegister(token)
      const signed = await signer.signBase64Transaction(built.transaction)
      const res = await sendRegister(token, { requestId: built.requestId, signedTransaction: signed })
      if (res.status !== 'success') throw new Error(res.message ?? 'Phoenix registration did not confirm.')
      return res
    },
    onError: (e) => {
      if (!isWalletCancel(e)) setError(messageOf(e))
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      refreshState()
    },
  })

  const depositMargin = useMutation({
    mutationFn: async (amountUsd: number) => {
      if (!token) throw new Error('Sign in with your wallet first.')
      const built = await buildDeposit(token, amountUsd)
      const signed = await signer.signBase64Transaction(built.transaction)
      const res = await submitPerp(token, { requestId: built.requestId, signedTransaction: signed })
      if (res.status !== 'success') throw new Error(res.message ?? 'Deposit did not confirm.')
      return res
    },
    onError: (e) => {
      if (!isWalletCancel(e)) setError(messageOf(e))
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      refreshState()
    },
  })

  const withdrawMargin = useMutation({
    mutationFn: async (amountUsd: number) => {
      if (!token) throw new Error('Sign in with your wallet first.')
      const built = await buildWithdraw(token, amountUsd)
      const signed = await signer.signBase64Transaction(built.transaction)
      const res = await submitPerp(token, { requestId: built.requestId, signedTransaction: signed })
      if (res.status !== 'success') throw new Error(res.message ?? 'Withdraw did not confirm.')
      return { amountUsd, res }
    },
    onError: (e) => {
      if (!isWalletCancel(e)) setError(messageOf(e))
    },
    onMutate: () => setError(null),
    onSuccess: ({ amountUsd, res }) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      refreshState()
      void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      void queryClient.invalidateQueries({ queryKey: ['alerts'] })
      notifyLocalTransaction({
        actionLabel: 'Portfolio',
        body: `$${amountUsd.toFixed(2)} USDC moved from Phoenix margin back to your Pulse Wallet`,
        cluster: 'mainnet',
        id: res.signature,
        mint: 'VERSUS',
        screen: 'portfolio',
        symbol: 'USDC',
        title: `Withdrew $${amountUsd.toFixed(2)} USDC`,
        tone: 'received',
      })
    },
  })

  const setupSubaccounts = useMutation({
    mutationFn: async () => {
      if (!token) throw new Error('Sign in with your wallet first.')
      const built = await versusLiveApi.setup(token)
      const signed = await signer.signBase64Transaction(built.transaction)
      return versusLiveApi.setupSubmit(token, signed)
    },
    onError: (e) => {
      if (!isWalletCancel(e)) setError(messageOf(e))
    },
    onMutate: () => setError(null),
    onSuccess: () => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      refreshState()
    },
  })

  const previewMutation = useMutation({
    mutationFn: async (op: 'open' | 'close') => {
      const slipChoice = SLIPPAGE_STEPS[slippageIdx] ?? 50
      const slippageBps = slipChoice > 0 ? slipChoice : 50
      const tightBoundTest = slipChoice === -1
      const totalMargin = Number(totalMarginText) || (mode === 'sandbox' ? 100 : 4)

      if (mode === 'sandbox') {
        if (!sbId) throw new Error('Sandbox session is still starting.')
        const res =
          op === 'open'
            ? await versusApi.previewOpen(token, sbId, {
                leverage,
                long: longSym as VersusSymbol,
                marginUsd: Math.max(10, totalMargin / 2),
                short: shortSym as VersusSymbol,
              })
            : await versusApi.previewClose(token, sbId)
        setSandboxQuote(res.quote)
        setLiveQuote(null)
        return
      }

      if (!token) throw new Error('Sign in with your wallet to preview a live pair.')
      const res =
        op === 'open'
          ? await versusLiveApi.previewOpen(token, {
              leverage,
              long: longSym,
              short: shortSym,
              slippageBps,
              tightBoundTest,
              totalMarginUsd: totalMargin,
            })
          : await versusLiveApi.previewClose(token, slippageBps, tightBoundTest)
      setLiveQuote(res.quote)
      setSandboxQuote(null)
    },
    onError: (e) => setError(messageOf(e)),
    onMutate: () => setError(null),
    onSuccess: () => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      setStep('review')
    },
  })

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (mode === 'sandbox') {
        if (!sandboxQuote || !sbId) throw new Error('Preview the pair first.')
        const res =
          sandboxQuote.operation === 'open'
            ? await versusApi.open(token, sbId, sandboxQuote.quoteId, requestKey())
            : await versusApi.close(token, sbId, sandboxQuote.quoteId, requestKey())
        return { kind: 'sandbox' as const, receipt: res.receipt }
      }

      if (!liveQuote || !token) throw new Error('Preview the pair first.')
      const built = await versusLiveApi.build(token, liveQuote.quoteId)
      const signed = await signer.signBase64Transaction(built.transaction)
      const res = await versusLiveApi.submit(token, built.requestId, signed)
      return { kind: 'live' as const, receipt: res.receipt }
    },
    onError: (e) => {
      if (!isWalletCancel(e)) setError(messageOf(e))
    },
    onMutate: () => setError(null),
    onSuccess: (res) => {
      refreshState()
      if (res.kind === 'sandbox') {
        const r = res.receipt
        setLastSandboxReceipt(r)
        setSandboxQuote(null)
        if (r.status === 'pass') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
          setStep(r.kind === 'open' ? 'open' : 'pick')
        } else {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
          setRejected(sandboxReceiptToRejected(r))
          setStep('rejected')
        }
        return
      }

      const r = res.receipt
      setLiveQuote(null)
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      void queryClient.invalidateQueries({ queryKey: ['alerts'] })
      if (r.status === 'pass') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        setStep(r.kind === 'open' ? 'open' : 'pick')
        notifyLocalTransaction({
          actionLabel: r.solscanUrl ? 'Solscan' : 'View',
          body: `Both legs executed atomically · Fee $${r.estimatedFeesUsd.toFixed(3)} · Mainnet`,
          cluster: 'mainnet',
          id: r.signature,
          mint: 'VERSUS',
          screen: 'versus',
          symbol: r.longSymbol,
          title:
            r.kind === 'open'
              ? `Opened Long ${r.longSymbol} / Short ${r.shortSymbol}`
              : `Closed ${r.longSymbol} / ${r.shortSymbol} pair`,
          tone: 'success',
          url: r.solscanUrl ?? undefined,
        })
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)
        setRejected(liveReceiptToRejected(r))
        setStep('rejected')
      }
    },
  })

  const scenarioMutation = useMutation({
    mutationFn: (id: string) => versusApi.scenario(token, sbId, id),
    onError: (e) => setError(messageOf(e)),
    onSuccess: (s) => {
      queryClient.setQueryData(['versus', 'sandbox', 'state', sbId], s)
    },
  })

  const resetMutation = useMutation({
    mutationFn: () => versusApi.reset(token, sbId),
    onError: (e) => setError(messageOf(e)),
    onSuccess: (s) => {
      setLastSandboxReceipt(null)
      setSandboxQuote(null)
      setRejected(null)
      setStep('pick')
      queryClient.setQueryData(['versus', 'sandbox', 'state', sbId], s)
    },
  })

  const swapLegs = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    const prevLong = longSym
    setLongSym(shortSym)
    setShortSym(prevLong)
  }

  // ---- Derive unified views for Screens 2 & 3 ----

  const unifiedQuote: UnifiedQuote | null = useMemo(() => {
    if (mode === 'sandbox' && sandboxQuote) {
      const [a, b] = sandboxQuote.legs
      return {
        estimatedFeesUsd: a.estimatedFeeUsd + b.estimatedFeeUsd,
        expectedRatio: sandboxQuote.expectedRatio,
        grossNotionalUsd: a.expectedNotionalUsd + b.expectedNotionalUsd,
        leverage: sandboxQuote.leverage,
        longNotionalUsd: a.expectedNotionalUsd,
        longSymbol: sandboxQuote.longSymbol,
        operation: sandboxQuote.operation,
        priceSource: sandboxQuote.priceSource,
        quoteId: sandboxQuote.quoteId,
        ratioBound: sandboxQuote.ratioBound,
        residualUsd: sandboxQuote.expectedResidualUsd,
        shortNotionalUsd: b.expectedNotionalUsd,
        shortSymbol: sandboxQuote.shortSymbol,
        slippageBps: sandboxQuote.slippageBps,
        totalCollateralUsd: sandboxQuote.marginUsdPerLeg * 2,
      }
    }
    if (mode === 'live' && liveQuote) {
      return {
        estimatedFeesUsd: liveQuote.estimatedTotalFeesUsd,
        expectedRatio: liveQuote.expectedRatio,
        grossNotionalUsd: liveQuote.grossNotionalUsd,
        leverage: liveQuote.leverage,
        longNotionalUsd: liveQuote.legs[0].expectedNotionalUsd,
        longSymbol: liveQuote.longSymbol,
        operation: liveQuote.operation,
        priceSource: liveQuote.priceSource,
        quoteId: liveQuote.quoteId,
        ratioBound: liveQuote.ratioBound,
        residualUsd: liveQuote.expectedResidualUsd,
        shortNotionalUsd: liveQuote.legs[1].expectedNotionalUsd,
        shortSymbol: liveQuote.shortSymbol,
        slippageBps: liveQuote.slippageBps,
        tightBoundTest: liveQuote.tightBoundTest,
        totalCollateralUsd: liveQuote.totalCollateralUsd,
      }
    }
    return null
  }, [liveQuote, mode, sandboxQuote])

  const unifiedOpenPair: UnifiedOpenPair | null = useMemo(() => {
    if (mode === 'sandbox' && sbView?.openPair) {
      const p = sbView.openPair
      const liveLegs = sbView.live ?? []
      const legA = liveLegs.find((l) => l.symbol === p.longSymbol)
      const legB = liveLegs.find((l) => l.symbol === p.shortSymbol)
      const totalCollateral = p.marginUsdPerLeg * 2
      const longPnl = legA?.unrealizedPnlUsd ?? 0
      const shortPnl = legB?.unrealizedPnlUsd ?? 0
      const totalPnl = longPnl + shortPnl
      const fees =
        lastSandboxReceipt?.takerFeesUsd.reduce<number>((sum, f) => sum + (f ?? 0), 0) ??
        totalCollateral * p.leverage * 0.0005
      return {
        computeUnits: lastSandboxReceipt?.computeUnits ?? null,
        entryRatio: p.entryRatio,
        feesUsd: fees,
        guardProgram: lastSandboxReceipt?.guardProgram,
        logs: lastSandboxReceipt?.logs ?? [],
        longPnlPct: p.marginUsdPerLeg > 0 ? (longPnl / p.marginUsdPerLeg) * 100 : 0,
        longPnlUsd: longPnl,
        longPrice: sbView.prices[p.longSymbol] ?? 0,
        longSymbol: p.longSymbol,
        shortPnlPct: p.marginUsdPerLeg > 0 ? (shortPnl / p.marginUsdPerLeg) * 100 : 0,
        shortPnlUsd: shortPnl,
        shortPrice: sbView.prices[p.shortSymbol] ?? 0,
        shortSymbol: p.shortSymbol,
        signature: lastSandboxReceipt?.signature ?? null,
        solscanUrl: null,
        totalCollateralUsd: totalCollateral,
        totalPnlPct: totalCollateral > 0 ? (totalPnl / totalCollateral) * 100 : 0,
        totalPnlUsd: totalPnl,
      }
    }
    if (mode === 'live' && liveStateQuery.data?.openPair) {
      const p = liveStateQuery.data.openPair
      const lr = liveStateQuery.data.lastReceipt
      const sig = p.entrySignature ?? lr?.signature ?? null
      return {
        computeUnits: lr?.computeUnits ?? null,
        entryRatio: p.entryRatio,
        feesUsd: p.estimatedFeesUsd,
        guardProgram: liveStateQuery.data.guardProgramId,
        logs: lr?.logs ?? [],
        longPnlPct: p.longPnlPct,
        longPnlUsd: p.longPnlUsd,
        longPrice: p.longMarkPrice,
        longSymbol: p.longSymbol,
        shortPnlPct: p.shortPnlPct,
        shortPnlUsd: p.shortPnlUsd,
        shortPrice: p.shortMarkPrice,
        shortSymbol: p.shortSymbol,
        signature: sig,
        solscanUrl: sig ? `https://solscan.io/tx/${sig}` : null,
        totalCollateralUsd: p.totalCollateralUsd,
        totalPnlPct: p.totalPnlPct,
        totalPnlUsd: p.totalPnlUsd,
      }
    }
    return null
  }, [lastSandboxReceipt, liveStateQuery.data, mode, sbView])

  const busy =
    previewMutation.isPending ||
    approveMutation.isPending ||
    registerPhoenix.isPending ||
    depositMargin.isPending ||
    withdrawMargin.isPending ||
    setupSubaccounts.isPending ||
    scenarioMutation.isPending ||
    resetMutation.isPending

  const toggleMode = versusSandboxEnabled
    ? () => {
        const next: VersusMode = mode === 'live' ? 'sandbox' : 'live'
        setStep('pick')
        setModeOverride(next)
        setTotalMarginText(next === 'sandbox' ? '100' : '4')
        setError(null)
        if (next === 'sandbox') {
          if (!SANDBOX_SYMBOLS.includes(longSym as VersusSymbol)) setLongSym('SOL')
          if (!SANDBOX_SYMBOLS.includes(shortSym as VersusSymbol)) setShortSym('ETH')
        }
      }
    : undefined

  // ---- Render Screens 2, 3, 4 ----

  if (step === 'review' && unifiedQuote) {
    return (
      <Screen tabbed={tabbed}>
        <ReviewPairView
          busy={approveMutation.isPending || previewMutation.isPending}
          error={error}
          guardDeployed={guardDeployed}
          imageFor={imageFor}
          mode={mode}
          onApprove={() => approveMutation.mutate()}
          onBack={() => {
            setError(null)
            setStep(unifiedQuote.operation === 'close' ? 'open' : 'pick')
          }}
          onCycleSlippage={
            mode === 'live'
              ? () => {
                  const next = (slippageIdx + 1) % SLIPPAGE_STEPS.length
                  setSlippageIdx(next)
                  setTimeout(() => previewMutation.mutate(unifiedQuote.operation), 0)
                }
              : undefined
          }
          quote={unifiedQuote}
          sandboxAvailable={versusSandboxEnabled}
        />
      </Screen>
    )
  }

  if (step === 'open' && unifiedOpenPair) {
    return (
      <Screen tabbed={tabbed}>
        <OpenPairView
          busy={busy}
          chartPoints={chartQuery.data?.perfPoints ?? []}
          error={error}
          guardDeployed={guardDeployed}
          imageFor={imageFor}
          mode={mode}
          onBack={() => setStep('pick')}
          onClosePair={() => previewMutation.mutate('close')}
          onMovePrices={mode === 'sandbox' ? () => scenarioMutation.mutate('move_prices') : undefined}
          onRangeChange={setRange}
          pair={unifiedOpenPair}
          range={range}
          sandboxAvailable={versusSandboxEnabled}
        />
      </Screen>
    )
  }

  if (step === 'rejected' && rejected) {
    return (
      <Screen tabbed={tabbed}>
        <GuardRejectedView
          guardDeployed={guardDeployed}
          imageFor={imageFor}
          mode={mode}
          onBack={() => {
            setError(null)
            setStep('pick')
          }}
          rejected={rejected}
          sandboxAvailable={versusSandboxEnabled}
        />
      </Screen>
    )
  }

  // ---- Screen 1 — Versus Pair Picker & Live Ratio Chart (matches reference screen 1) ----

  const chartPoints = chartTab === 'ratio' ? (chartQuery.data?.ratioPoints ?? []) : (chartQuery.data?.perfPoints ?? [])
  const currentRatio =
    chartQuery.data?.currentRatio ??
    (mode === 'sandbox' && sbView
      ? (sbView.prices[longSym as VersusSymbol] ?? 1) / (sbView.prices[shortSym as VersusSymbol] ?? 1)
      : 0)
  const latestPerf = chartQuery.data?.perfPoints.at(-1)?.[1] ?? 0
  const headlineChange = chartTab === 'ratio' ? (chartQuery.data?.ratioChangePct ?? 0) : latestPerf
  const chartUp = headlineChange >= 0
  const chartColor = chartUp ? colors.up : colors.down

  const marginPresets = mode === 'sandbox' ? [40, 100, 200, 500] : [2, 4, 10, 20]
  const totalMarginNum = Number(totalMarginText) || (mode === 'sandbox' ? 100 : 4)
  const liveNeedsRegister = mode === 'live' && Boolean(token) && liveStateQuery.data && !liveStateQuery.data.registered
  const liveNeedsSetup = mode === 'live' && liveStateQuery.data?.registered && !liveStateQuery.data.subaccountsReady
  const liveFreeUsd = liveStateQuery.data?.freeUsd ?? 0
  const liveNeedsDeposit =
    mode === 'live' &&
    Boolean(liveStateQuery.data?.registered) &&
    Boolean(liveStateQuery.data?.subaccountsReady) &&
    !unifiedOpenPair &&
    liveFreeUsd + 0.01 < totalMarginNum
  const depositNeededUsd = Math.max(1, Math.ceil(totalMarginNum - liveFreeUsd))

  return (
    <Screen tabbed={tabbed}>
      {/* Top Bar */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 10,
          minHeight: 48,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          {tabbed ? (
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.accentTint,
                borderColor: 'rgba(97,238,129,0.34)',
                borderRadius: 12,
                borderWidth: 1,
                height: 36,
                justifyContent: 'center',
                width: 36,
              }}
            >
              <Swords color={colors.accent} size={18} />
            </View>
          ) : (
            <AppPressable
              accessibilityLabel="Back"
              onPress={() => (router.canGoBack() ? router.back() : undefined)}
              style={{ alignItems: 'center', height: 40, justifyContent: 'center', marginLeft: -8, width: 40 }}
            >
              <ArrowLeft color={colors.text} size={22} />
            </AppPressable>
          )}
          <View>
            <Text style={[text.title, { color: colors.text, lineHeight: 22 }]}>Versus</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>Atomic pair trading</Text>
          </View>
        </View>
        <AppPressable
          accessibilityLabel="About Versus"
          onPress={() => setInfoOpen(true)}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 36,
            justifyContent: 'center',
            width: 36,
          }}
        >
          <Info color={colors.textMuted} size={18} />
        </AppPressable>
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 14, paddingBottom: tabbed ? 120 : 32 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <ModeBanner
          guardDeployed={guardDeployed}
          mode={mode}
          onToggleMode={toggleMode}
          sandboxAvailable={versusSandboxEnabled}
        />

        {/* If a pair is already open, surface a crisp 1-tap banner to jump into Screen 3 */}
        {unifiedOpenPair ? (
          <AppPressable
            accessibilityLabel="View open pair"
            onPress={() => setStep('open')}
            style={{
              alignItems: 'center',
              backgroundColor: colors.safeBg,
              borderColor: 'rgba(97,238,129,0.35)',
              borderRadius: 16,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <View style={{ backgroundColor: colors.up, borderRadius: 4, height: 8, width: 8 }} />
              <View>
                <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                  {`Open: ${unifiedOpenPair.longSymbol} / ${unifiedOpenPair.shortSymbol}`}
                </Text>
                <Text style={[text.caption, { color: colors.safeFg }]}>Tap to view live Pair P&L or close</Text>
              </View>
            </View>
            <Text
              style={[text.bodyStrong, tabular, { color: unifiedOpenPair.totalPnlUsd >= 0 ? colors.up : colors.down }]}
            >
              {`${unifiedOpenPair.totalPnlUsd >= 0 ? '+' : '-'}$${Math.abs(unifiedOpenPair.totalPnlUsd).toFixed(2)}`}
            </Text>
          </AppPressable>
        ) : null}

        {/* Ratio | Performance Segmented Control */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
          }}
        >
          {(['ratio', 'performance'] as const).map((tab) => {
            const active = chartTab === tab
            return (
              <AppPressable
                key={tab}
                accessibilityLabel={tab === 'ratio' ? 'Ratio chart' : 'Performance chart'}
                onPress={() => setChartTab(tab)}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? colors.accent : 'transparent',
                  borderRadius: radius.pill,
                  justifyContent: 'center',
                  minHeight: 38,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text style={[text.label, { color: active ? colors.accentInk : colors.textMuted }]}>
                  {tab === 'ratio' ? 'Ratio' : 'Performance'}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        {/* Long ⇄ Short Selector Row (matching reference!) */}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          {/* Long Card */}
          <AppPressable
            accessibilityLabel="Choose Long token"
            onPress={() => setPickerSide('long')}
            style={{
              backgroundColor: 'rgba(92,232,135,0.06)',
              borderColor: 'rgba(92,232,135,0.45)',
              borderRadius: 16,
              borderWidth: 1,
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <Text style={[text.caption, { color: colors.up, fontWeight: '600' }]}>Long</Text>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <TokenAvatar imageUrl={imageFor(longSym)} size={28} symbol={longSym} />
                <Text style={[text.headline, { color: colors.text }]}>{longSym}</Text>
              </View>
              <ChevronDown color={colors.textMuted} size={18} />
            </View>
          </AppPressable>

          {/* Center Swap Button */}
          <AppPressable
            accessibilityLabel="Swap Long and Short"
            onPress={swapLegs}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderColor: colors.hairline,
              borderRadius: radius.pill,
              borderWidth: 1,
              height: 40,
              justifyContent: 'center',
              width: 40,
            }}
          >
            <ArrowLeftRight color={colors.text} size={17} />
          </AppPressable>

          {/* Short Card */}
          <AppPressable
            accessibilityLabel="Choose Short token"
            onPress={() => setPickerSide('short')}
            style={{
              backgroundColor: 'rgba(248,98,116,0.06)',
              borderColor: 'rgba(248,98,116,0.45)',
              borderRadius: 16,
              borderWidth: 1,
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 12,
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <Text style={[text.caption, { color: colors.down, fontWeight: '600' }]}>Short</Text>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <TokenAvatar imageUrl={imageFor(shortSym)} size={28} symbol={shortSym} />
                <Text style={[text.headline, { color: colors.text }]}>{shortSym}</Text>
              </View>
              <ChevronDown color={colors.textMuted} size={18} />
            </View>
          </AppPressable>
        </View>

        {/* Chart Card */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: 18,
            borderWidth: 1,
            gap: 10,
            padding: 16,
          }}
        >
          <View style={{ alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                {chartTab === 'ratio' ? `${longSym} / ${shortSym} ratio` : `${longSym} vs ${shortSym} spread`}
              </Text>
              <Text style={[text.titleXl, tabular, { color: colors.text, fontSize: 28, lineHeight: 34 }]}>
                {chartTab === 'ratio' ? (currentRatio > 0 ? fmtRatio(currentRatio) : '—') : fmtSignedPct(latestPerf)}
              </Text>
            </View>
            <View
              style={{
                backgroundColor: chartUp ? colors.safeBg : colors.dangerBg,
                borderRadius: radius.pill,
                paddingHorizontal: 10,
                paddingVertical: 4,
              }}
            >
              <Text style={[text.micro, tabular, { color: chartColor, fontWeight: '700' }]}>
                {`${fmtSignedPct(headlineChange)} (${range.toUpperCase()})`}
              </Text>
            </View>
          </View>

          <VersusChart
            color={chartColor}
            height={144}
            mode={chartTab}
            onRangeChange={setRange}
            points={chartPoints}
            range={range}
          />

          <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
            {chartQuery.data?.source ?? 'Live Phoenix Eternal candles'}
          </Text>
        </View>

        {/* Total Margin + Leverage Side-by-Side Inputs */}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1.35, gap: 6 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Total margin</Text>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                minHeight: 48,
                paddingHorizontal: 14,
              }}
            >
              <Text style={[text.headline, { color: colors.textMuted, marginRight: 4 }]}>$</Text>
              <TextInput
                accessibilityLabel="Total margin in USD"
                keyboardType="decimal-pad"
                onChangeText={(t) => setTotalMarginText(t.replace(/[^0-9.]/g, ''))}
                placeholder={mode === 'sandbox' ? '100' : '4'}
                placeholderTextColor={colors.textFaint}
                style={[text.headline, tabular, { color: colors.text, flex: 1, paddingVertical: 8 }]}
                value={totalMarginText}
              />
            </View>
          </View>

          <View style={{ flex: 1, gap: 6 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Leverage</Text>
            <AppPressable
              accessibilityLabel="Cycle leverage"
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
                const idx = LEVERAGES.indexOf(leverage as (typeof LEVERAGES)[number])
                setLeverage(LEVERAGES[(idx + 1) % LEVERAGES.length] ?? 2)
              }}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 48,
                paddingHorizontal: 14,
              }}
            >
              <Text style={[text.headline, tabular, { color: colors.text }]}>{`${leverage}x`}</Text>
              <ChevronDown color={colors.textMuted} size={18} />
            </AppPressable>
          </View>
        </View>

        {/* Quick margin preset chips */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {marginPresets.map((amt) => {
            const active = Number(totalMarginText) === amt
            return (
              <AppPressable
                key={amt}
                accessibilityLabel={`Set total margin $${amt}`}
                onPress={() => setTotalMarginText(String(amt))}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? colors.surface3 : colors.surface,
                  borderColor: active ? 'rgba(97,238,129,0.45)' : colors.hairline,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  paddingVertical: 8,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text style={[text.micro, tabular, { color: active ? colors.accent : colors.textMuted }]}>
                  {`$${amt}`}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        {/* Live account readiness / Sandbox connecting states */}
        {mode === 'sandbox' && sbSession.isPending ? (
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              gap: 10,
              justifyContent: 'center',
              paddingVertical: 8,
            }}
          >
            <PulseLoader color={colors.accent} size={20} />
            <Text style={[text.caption, { color: colors.textMuted }]}>Starting local LiteSVM…</Text>
          </View>
        ) : null}

        {mode === 'sandbox' && sbSession.error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.35)',
              borderRadius: 14,
              borderWidth: 1,
              gap: 6,
              padding: 12,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{messageOf(sbSession.error)}</Text>
            <AppPressable onPress={() => void sbSession.refetch()}>
              <Text style={[text.micro, { color: colors.text }]}>Tap to retry</Text>
            </AppPressable>
          </View>
        ) : null}

        {liveNeedsRegister ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 14,
              borderWidth: 1,
              padding: 12,
            }}
          >
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Step 1 of 3: Enable your Phoenix Perps account (~0.015 SOL one-time rent).
            </Text>
          </View>
        ) : liveNeedsSetup ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 14,
              borderWidth: 1,
              padding: 12,
            }}
          >
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Step 2 of 3: Create your two isolated Versus subaccounts (~0.028 SOL one-time rent).
            </Text>
          </View>
        ) : liveNeedsDeposit ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 14,
              borderWidth: 1,
              padding: 12,
            }}
          >
            <Text style={[text.caption, { color: colors.textMuted }]}>
              {`Phoenix margin balance: $${liveFreeUsd.toFixed(2)}. Deposit $${depositNeededUsd} USDC to trade this $${totalMarginNum.toFixed(0)} pair.`}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.35)',
              borderRadius: 14,
              borderWidth: 1,
              padding: 12,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text>
          </View>
        ) : null}

        {/* Primary CTA */}
        {liveNeedsRegister ? (
          <PrimaryButton
            disabled={busy}
            label="Enable Phoenix Perps (one-time)"
            loading={registerPhoenix.isPending}
            onPress={() => registerPhoenix.mutate()}
          />
        ) : liveNeedsSetup ? (
          <PrimaryButton
            disabled={busy}
            label="Enable Versus subaccounts (one-time)"
            loading={setupSubaccounts.isPending}
            onPress={() => setupSubaccounts.mutate()}
          />
        ) : liveNeedsDeposit ? (
          <PrimaryButton
            disabled={busy}
            label={`Deposit $${depositNeededUsd} USDC to Phoenix`}
            loading={depositMargin.isPending}
            onPress={() => depositMargin.mutate(depositNeededUsd)}
          />
        ) : (
          <PrimaryButton
            disabled={busy || (mode === 'sandbox' && !sbId)}
            label={unifiedOpenPair ? 'View open pair →' : 'Review pair →'}
            loading={previewMutation.isPending}
            onPress={() => {
              if (unifiedOpenPair) setStep('open')
              else previewMutation.mutate('open')
            }}
          />
        )}

        {/* 1-tap Withdraw free Phoenix margin back to Pulse Wallet */}
        {mode === 'live' && !unifiedOpenPair && liveFreeUsd >= 0.05 ? (
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 16,
              borderWidth: 1,
              flexDirection: 'row',
              gap: 10,
              justifyContent: 'space-between',
              paddingHorizontal: 14,
              paddingVertical: 11,
            }}
          >
            <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.accentTint,
                  borderRadius: 11,
                  height: 34,
                  justifyContent: 'center',
                  width: 34,
                }}
              >
                <Wallet color={colors.accent} size={16} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[text.bodyStrong, tabular, { color: colors.text, fontSize: 13.5 }]}>
                  {`Phoenix margin · $${liveFreeUsd.toFixed(2)}`}
                </Text>
                <Text numberOfLines={1} style={[text.micro, { color: colors.textMuted }]}>
                  Ready to trade or withdraw to wallet
                </Text>
              </View>
            </View>
            <AppPressable
              accessibilityLabel="Withdraw Phoenix margin to Pulse Wallet"
              disabled={busy}
              onPress={() => {
                const amt = Math.floor(liveFreeUsd * 100) / 100
                if (amt >= 0.05) withdrawMargin.mutate(amt)
              }}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderColor: 'rgba(97,238,129,0.38)',
                borderRadius: radius.pill,
                borderWidth: 1,
                opacity: busy ? 0.55 : 1,
                paddingHorizontal: 12,
                paddingVertical: 7,
              }}
            >
              <Text style={[text.micro, { color: colors.accent, fontWeight: '700' }]}>
                {withdrawMargin.isPending ? 'Withdrawing…' : 'Withdraw'}
              </Text>
            </AppPressable>
          </View>
        ) : null}

        {/* Footer note / Sandbox test scenarios bar */}
        {mode === 'sandbox' && sbView ? (
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 16,
              borderWidth: 1,
              gap: 10,
              padding: 12,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <FlaskConical color={colors.riskyFg} size={14} />
                <Text style={[text.micro, { color: colors.textMuted }]}>Demo test scenario</Text>
              </View>
              <AppPressable
                accessibilityLabel="Reset sandbox"
                disabled={busy}
                onPress={() => resetMutation.mutate()}
                style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}
              >
                <RotateCcw color={colors.textMuted} size={12} />
                <Text style={[text.micro, { color: colors.textMuted }]}>Reset</Text>
              </AppPressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  ['success', 'Success'],
                  ['low_depth', 'Low depth'],
                  ['guard_bound', 'Guard bound'],
                ] as const
              ).map(([id, label]) => {
                const active = sbView.scenario === id
                return (
                  <AppPressable
                    key={id}
                    accessibilityLabel={`Scenario ${label}`}
                    onPress={() => scenarioMutation.mutate(id)}
                    style={{
                      alignItems: 'center',
                      backgroundColor: active ? colors.surface3 : colors.surface2,
                      borderColor: active ? 'rgba(242,193,78,0.45)' : colors.hairline,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      paddingVertical: 7,
                    }}
                    wrapperStyle={{ flex: 1 }}
                  >
                    <Text style={[text.micro, { color: active ? colors.riskyFg : colors.textMuted }]}>{label}</Text>
                  </AppPressable>
                )
              })}
            </View>
          </View>
        ) : (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center', paddingTop: 2 }}>
            <ShieldCheck color={guardDeployed ? colors.accent : colors.textFaint} size={14} />
            <Text style={[text.micro, { color: colors.textFaint }]}>
              {guardDeployed
                ? `Mainnet beta · $${liveMarketsQuery.data?.pilotMinMarginPerLegUsd ?? 1}–$${liveMarketsQuery.data?.pilotMaxMarginPerLegUsd ?? 25}/leg · Free: $${(liveStateQuery.data?.freeUsd ?? 0).toFixed(2)}`
                : 'Live Phoenix prices · Deploy Spread Guard to enable mainnet signing'}
            </Text>
          </View>
        )}
      </ScrollView>

      {/* Token Picker Modal */}
      <VersusTokenModal
        disabledSymbol={pickerSide === 'long' ? shortSym : longSym}
        markets={allMarkets}
        onClose={() => setPickerSide(null)}
        onSelect={(sym) => {
          if (pickerSide === 'long') setLongSym(sym)
          else if (pickerSide === 'short') setShortSym(sym)
        }}
        selectedSymbol={pickerSide === 'long' ? longSym : shortSym}
        side={pickerSide ?? 'long'}
        visible={pickerSide !== null}
      />

      {/* Info Modal */}
      <Modal animationType="fade" onRequestClose={() => setInfoOpen(false)} transparent visible={infoOpen}>
        <Pressable
          onPress={() => setInfoOpen(false)}
          style={{ backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'center', padding: 24 }}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 22,
              borderWidth: 1,
              gap: 10,
              padding: 20,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.headline, { color: colors.text }]}>How Versus works</Text>
              <AppPressable onPress={() => setInfoOpen(false)}>
                <X color={colors.textMuted} size={20} />
              </AppPressable>
            </View>
            <Text style={[text.body, { color: colors.textMuted }]}>
              Versus trades relative strength — Long one asset, Short another — in a single atomic Solana transaction.
            </Text>
            <Text style={[text.body, { color: colors.textMuted }]}>
              Pulse’s on-chain Spread Guard executes both Phoenix Eternal legs via CPI and inspects actual fill return
              data before committing: exact whole lots, per-leg price limits, executed ratio bound, and entry residual
              cap. If any check fails, both legs revert together so you are never left one-legged.
            </Text>
            <Text style={[text.micro, { color: colors.textFaint }]}>
              {`Guard program: ${liveMarketsQuery.data?.guardProgramId ?? 'Ed429Dm9…GpSWv'}`}
            </Text>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  )
}
