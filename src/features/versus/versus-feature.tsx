import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import {
  ArrowLeft,
  ArrowLeftRight,
  ChevronDown,
  ChevronRight,
  FlaskConical,
  Info,
  RotateCcw,
  Wallet,
} from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'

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
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { VideoHeaderBg } from '@/shared/ui/video-header-bg'

const VERSUS_HEADER_VIDEO = require('../../../assets/videos/versus-header.mp4') as number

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
const fmtSignedUsd = (v: number) => {
  const abs = Math.abs(v)
  const d = abs > 0 && abs < 0.01 ? 4 : 2
  return `${v >= 0 ? '+' : '-'}$${abs.toFixed(d)}`
}
const fmtPrice = (v: number) =>
  v >= 1000
    ? `$${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
    : v >= 1
      ? `$${v.toFixed(2)}`
      : `$${v.toFixed(4)}`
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
  const [marginSheetOpen, setMarginSheetOpen] = useState(false)
  const [depositChoice, setDepositChoice] = useState(5)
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
      setMarginSheetOpen(false)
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
      setMarginSheetOpen(false)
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
      setMarginSheetOpen(false)
      refreshState()
      void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      void queryClient.invalidateQueries({ queryKey: ['history'] })
      void queryClient.invalidateQueries({ queryKey: ['alerts'] })
      notifyLocalTransaction({
        actionLabel: 'View portfolio',
        body: `$${amountUsd.toFixed(2)} USDC has been moved from your Phoenix margin account back into your Pulse Wallet.`,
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
      setMarginSheetOpen(false)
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
          actionLabel: r.solscanUrl ? 'View on Solscan' : 'Open Versus',
          body:
            r.kind === 'open'
              ? `Both Long ${r.longSymbol} and Short ${r.shortSymbol} legs filled atomically in one Solana transaction with an estimated fee of $${r.estimatedFeesUsd.toFixed(3)}.`
              : `Both ${r.longSymbol} and ${r.shortSymbol} legs closed atomically in one transaction. Your margin has returned to your Phoenix account.`,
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
  const longMarket = allMarkets.find((m) => m.symbol.toUpperCase() === longSym.toUpperCase())
  const shortMarket = allMarkets.find((m) => m.symbol.toUpperCase() === shortSym.toUpperCase())
  const estNotional = totalMarginNum * leverage
  const estFee = estNotional * 0.0005
  const liveNeedsRegister = mode === 'live' && Boolean(token) && liveStateQuery.data && !liveStateQuery.data.registered
  const liveNeedsSetup = mode === 'live' && liveStateQuery.data?.registered && !liveStateQuery.data.subaccountsReady
  const liveFreeUsd = liveStateQuery.data?.freeUsd ?? 0
  const showMarginPill = mode === 'live' && Boolean(token) && Boolean(liveStateQuery.data?.registered)
  const liveNeedsDeposit =
    mode === 'live' &&
    Boolean(liveStateQuery.data?.registered) &&
    Boolean(liveStateQuery.data?.subaccountsReady) &&
    !unifiedOpenPair &&
    liveFreeUsd + 0.01 < totalMarginNum
  const depositNeededUsd = Math.max(1, Math.ceil(totalMarginNum - liveFreeUsd))
  const withdrawableUsd = Math.floor(liveFreeUsd * 100) / 100

  return (
    <Screen tabbed={tabbed}>
      <VideoHeaderBg
        accentColor={colors.accent}
        animate
        aspectRatio={1080 / 660}
        focalY={0.35}
        heightOffset={260}
        idPrefix="versus"
        opacity={1}
        source={VERSUS_HEADER_VIDEO}
        topScrimOpacity={0.32}
      />
      {/* Clean Minimal Header */}
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          justifyContent: 'space-between',
          marginBottom: 8,
          minHeight: 46,
        }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          {!tabbed ? (
            <AppPressable
              accessibilityLabel="Back"
              onPress={() => (router.canGoBack() ? router.back() : undefined)}
              style={{ alignItems: 'center', height: 38, justifyContent: 'center', marginLeft: -8, width: 38 }}
            >
              <ArrowLeft color={colors.text} size={22} />
            </AppPressable>
          ) : null}
          <Text style={[text.title, { color: colors.text }]}>Versus</Text>
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          {showMarginPill ? (
            <AppPressable
              accessibilityLabel="Manage Phoenix margin"
              onPress={() => setMarginSheetOpen(true)}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.pill,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 6,
                height: 34,
                paddingHorizontal: 12,
              }}
            >
              <Wallet color={colors.textMuted} size={13} />
              <Text style={[text.micro, tabular, { color: colors.text, fontWeight: '600' }]}>
                {`$${liveFreeUsd.toFixed(2)}`}
              </Text>
            </AppPressable>
          ) : null}

          <AppPressable
            accessibilityLabel="About Versus"
            onPress={() => setInfoOpen(true)}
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
            <Info color={colors.textMuted} size={16} />
          </AppPressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 12, paddingBottom: tabbed ? 120 : 32 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <ModeBanner mode={mode} onToggleMode={toggleMode} sandboxAvailable={versusSandboxEnabled} />

        {/* Slim Open Pair Strip */}
        {unifiedOpenPair ? (
          <AppPressable
            accessibilityLabel="View open pair"
            onPress={() => setStep('open')}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface,
              borderColor: 'rgba(97,238,129,0.28)',
              borderRadius: 14,
              borderWidth: 1,
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingHorizontal: 14,
              paddingVertical: 11,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 9 }}>
              <View style={{ backgroundColor: colors.up, borderRadius: 4, height: 7, width: 7 }} />
              <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                {`${unifiedOpenPair.longSymbol} / ${unifiedOpenPair.shortSymbol}`}
              </Text>
              <Text style={[text.micro, { color: colors.textMuted }]}>Open</Text>
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
              <Text
                style={[
                  text.bodyStrong,
                  tabular,
                  { color: unifiedOpenPair.totalPnlUsd >= 0 ? colors.up : colors.down, fontSize: 14 },
                ]}
              >
                {fmtSignedUsd(unifiedOpenPair.totalPnlUsd)}
              </Text>
              <ChevronRight color={colors.textFaint} size={16} />
            </View>
          </AppPressable>
        ) : null}

        {/* Pair Selector: Long ⇄ Short */}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <AppPressable
            accessibilityLabel="Choose Long token"
            onPress={() => setPickerSide('long')}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 16,
              borderWidth: 1,
              gap: 6,
              paddingHorizontal: 13,
              paddingVertical: 11,
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
              <View style={{ backgroundColor: colors.up, borderRadius: 3, height: 6, width: 6 }} />
              <Text style={[text.micro, { color: colors.up, fontWeight: '600' }]}>Long</Text>
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <TokenAvatar imageUrl={imageFor(longSym)} size={26} symbol={longSym} />
                <Text style={[text.headline, { color: colors.text, fontSize: 17 }]}>{longSym}</Text>
              </View>
              <ChevronDown color={colors.textFaint} size={16} />
            </View>
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
              {longMarket ? fmtPrice(longMarket.markPrice) : '—'}
            </Text>
          </AppPressable>

          <AppPressable
            accessibilityLabel="Swap Long and Short"
            onPress={swapLegs}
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
            <ArrowLeftRight color={colors.textMuted} size={15} />
          </AppPressable>

          <AppPressable
            accessibilityLabel="Choose Short token"
            onPress={() => setPickerSide('short')}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 16,
              borderWidth: 1,
              gap: 6,
              paddingHorizontal: 13,
              paddingVertical: 11,
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
              <View style={{ backgroundColor: colors.down, borderRadius: 3, height: 6, width: 6 }} />
              <Text style={[text.micro, { color: colors.down, fontWeight: '600' }]}>Short</Text>
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                <TokenAvatar imageUrl={imageFor(shortSym)} size={26} symbol={shortSym} />
                <Text style={[text.headline, { color: colors.text, fontSize: 17 }]}>{shortSym}</Text>
              </View>
              <ChevronDown color={colors.textFaint} size={16} />
            </View>
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
              {shortMarket ? fmtPrice(shortMarket.markPrice) : '—'}
            </Text>
          </AppPressable>
        </View>

        {/* Chart Surface */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: 18,
            borderWidth: 1,
            gap: 10,
            padding: 15,
          }}
        >
          <View style={{ alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ gap: 2 }}>
              <Text style={[text.titleXl, tabular, { color: colors.text, fontSize: 28, lineHeight: 33 }]}>
                {chartTab === 'ratio' ? (currentRatio > 0 ? fmtRatio(currentRatio) : '—') : fmtSignedPct(latestPerf)}
              </Text>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <Text style={[text.micro, tabular, { color: chartColor, fontWeight: '600' }]}>
                  {fmtSignedPct(headlineChange)}
                </Text>
                <Text style={[text.micro, { color: colors.textFaint }]}>
                  {`${range.toUpperCase()} · ${longSym}/${shortSym}`}
                </Text>
              </View>
            </View>

            {/* Compact inline Ratio / % toggle */}
            <View
              style={{
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: 10,
                borderWidth: 1,
                flexDirection: 'row',
                padding: 2,
              }}
            >
              {(
                [
                  ['ratio', 'Ratio'],
                  ['performance', 'Spread %'],
                ] as const
              ).map(([tab, label]) => {
                const active = chartTab === tab
                return (
                  <AppPressable
                    key={tab}
                    accessibilityLabel={`${label} chart`}
                    onPress={() => setChartTab(tab)}
                    style={{
                      backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                      borderRadius: 8,
                      paddingHorizontal: 9,
                      paddingVertical: 5,
                    }}
                  >
                    <Text style={[text.micro, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                      {label}
                    </Text>
                  </AppPressable>
                )
              })}
            </View>
          </View>

          <VersusChart
            color={chartColor}
            height={140}
            mode={chartTab}
            onRangeChange={setRange}
            points={chartPoints}
            range={range}
          />
        </View>

        {/* Unified Order Card */}
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderRadius: 18,
            borderWidth: 1,
            gap: 12,
            padding: 15,
          }}
        >
          {/* Margin input + quick presets */}
          <View style={{ gap: 10 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.caption, { color: colors.textMuted }]}>Margin</Text>
              {showMarginPill ? (
                <AppPressable accessibilityLabel="Open Phoenix margin sheet" onPress={() => setMarginSheetOpen(true)}>
                  <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                    {`Available $${liveFreeUsd.toFixed(2)}`}
                  </Text>
                </AppPressable>
              ) : null}
            </View>

            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
              <Text style={[text.title, { color: colors.textMuted, fontSize: 24, lineHeight: 28 }]}>$</Text>
              <TextInput
                accessibilityLabel="Total margin in USD"
                keyboardType="decimal-pad"
                onChangeText={(t) => setTotalMarginText(t.replace(/[^0-9.]/g, ''))}
                placeholder={mode === 'sandbox' ? '100' : '4'}
                placeholderTextColor={colors.textFaint}
                style={[text.title, tabular, { color: colors.text, flex: 1, fontSize: 26, lineHeight: 30, padding: 0 }]}
                value={totalMarginText}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              {marginPresets.map((amt) => {
                const active = Number(totalMarginText) === amt
                return (
                  <AppPressable
                    key={amt}
                    accessibilityLabel={`Set total margin $${amt}`}
                    onPress={() => {
                      void Haptics.selectionAsync()
                      setTotalMarginText(String(amt))
                    }}
                    style={{
                      alignItems: 'center',
                      backgroundColor: active ? 'rgba(255,255,255,0.11)' : colors.surface2,
                      borderColor: active ? 'rgba(255,255,255,0.18)' : colors.hairline,
                      borderRadius: 10,
                      borderWidth: 1,
                      paddingVertical: 7,
                    }}
                    wrapperStyle={{ flex: 1 }}
                  >
                    <Text
                      style={[
                        text.micro,
                        tabular,
                        { color: active ? colors.text : colors.textMuted, fontWeight: '600' },
                      ]}
                    >
                      {`$${amt}`}
                    </Text>
                  </AppPressable>
                )
              })}
            </View>
          </View>

          <View style={{ backgroundColor: colors.hairline, height: 1 }} />

          {/* Inline Leverage Selector */}
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Leverage</Text>
            <View
              style={{
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: 10,
                borderWidth: 1,
                flexDirection: 'row',
                padding: 2,
                width: 196,
              }}
            >
              {LEVERAGES.map((lev) => {
                const active = leverage === lev
                return (
                  <AppPressable
                    key={lev}
                    accessibilityLabel={`Set leverage ${lev}x`}
                    onPress={() => {
                      void Haptics.selectionAsync()
                      setLeverage(lev)
                    }}
                    style={{
                      alignItems: 'center',
                      backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                      borderRadius: 8,
                      paddingVertical: 6,
                    }}
                    wrapperStyle={{ flex: 1 }}
                  >
                    <Text
                      style={[
                        text.micro,
                        tabular,
                        { color: active ? colors.text : colors.textMuted, fontWeight: '600' },
                      ]}
                    >
                      {`${lev}×`}
                    </Text>
                  </AppPressable>
                )
              })}
            </View>
          </View>

          <View style={{ backgroundColor: colors.hairline, height: 1 }} />

          {/* Compact Order Summary Row */}
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
              {`Notional $${estNotional.toFixed(2)}`}
            </Text>
            {liveNeedsDeposit ? (
              <Text style={[text.micro, tabular, { color: colors.riskyFg, fontWeight: '600' }]}>
                {`Deposit +$${depositNeededUsd} USDC to open`}
              </Text>
            ) : (
              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                {`Est. fee ~$${estFee.toFixed(3)}`}
              </Text>
            )}
          </View>
        </View>

        {/* Sandbox Connecting / Error States */}
        {mode === 'sandbox' && sbSession.isPending ? (
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              gap: 10,
              justifyContent: 'center',
              paddingVertical: 6,
            }}
          >
            <PulseLoader color={colors.accent} size={18} />
            <Text style={[text.caption, { color: colors.textMuted }]}>Starting local LiteSVM…</Text>
          </View>
        ) : null}

        {mode === 'sandbox' && sbSession.error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.32)',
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

        {error ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderColor: 'rgba(248,98,116,0.32)',
              borderRadius: 14,
              borderWidth: 1,
              paddingHorizontal: 14,
              paddingVertical: 11,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text>
          </View>
        ) : null}

        {/* One-time onboarding caption only when needed */}
        {liveNeedsRegister ? (
          <Text style={[text.micro, { color: colors.textMuted, textAlign: 'center' }]}>
            Initial Phoenix account setup (~0.015 SOL network rent)
          </Text>
        ) : liveNeedsSetup ? (
          <Text style={[text.micro, { color: colors.textMuted, textAlign: 'center' }]}>
            Initial isolated pair subaccounts (~0.028 SOL network rent)
          </Text>
        ) : null}

        {/* Single Confident Primary CTA */}
        {liveNeedsRegister ? (
          <PrimaryButton
            disabled={busy}
            label="Enable Phoenix Perps"
            loading={registerPhoenix.isPending}
            onPress={() => registerPhoenix.mutate()}
          />
        ) : liveNeedsSetup ? (
          <PrimaryButton
            disabled={busy}
            label="Enable Versus"
            loading={setupSubaccounts.isPending}
            onPress={() => setupSubaccounts.mutate()}
          />
        ) : liveNeedsDeposit ? (
          <PrimaryButton
            disabled={busy}
            label={`Deposit $${depositNeededUsd} USDC`}
            loading={depositMargin.isPending}
            onPress={() => depositMargin.mutate(depositNeededUsd)}
          />
        ) : (
          <PrimaryButton
            disabled={busy || (mode === 'sandbox' && !sbId)}
            label={unifiedOpenPair ? 'View open pair' : 'Review pair'}
            loading={previewMutation.isPending}
            onPress={() => {
              if (unifiedOpenPair) setStep('open')
              else previewMutation.mutate('open')
            }}
          />
        )}

        {/* Sandbox Test Scenarios (Sandbox mode only) */}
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
                <FlaskConical color={colors.riskyFg} size={13} />
                <Text style={[text.micro, { color: colors.textMuted }]}>Sandbox scenario</Text>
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
                      backgroundColor: active ? 'rgba(255,255,255,0.11)' : colors.surface2,
                      borderColor: active ? 'rgba(242,193,78,0.4)' : colors.hairline,
                      borderRadius: 10,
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
        ) : null}
      </ScrollView>

      {/* Token Picker Sheet */}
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

      {/* Phoenix Margin Management Sheet */}
      <GlassModal
        onClose={() => setMarginSheetOpen(false)}
        placement="bottom"
        showClose
        subtitle="Collateral returns here when a pair closes"
        title="Phoenix margin"
        visible={marginSheetOpen}
      >
        <View
          style={{
            backgroundColor: 'rgba(255,255,255,0.035)',
            borderColor: 'rgba(255,255,255,0.08)',
            borderRadius: 16,
            borderWidth: 1,
            gap: 4,
            padding: 16,
          }}
        >
          <Text style={[text.caption, { color: colors.textMuted }]}>Available balance</Text>
          <Text style={[text.titleXl, tabular, { color: colors.text, fontSize: 30, lineHeight: 36 }]}>
            {`$${liveFreeUsd.toFixed(2)}`}
          </Text>
          <Text style={[text.micro, { color: colors.textFaint }]}>
            {unifiedOpenPair ? 'Close your open pair to withdraw margin' : 'Ready to trade or withdraw to wallet'}
          </Text>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={[text.caption, { color: colors.textMuted }]}>Quick deposit (USDC)</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[2, 5, 10, 25].map((amt) => {
              const active = depositChoice === amt
              return (
                <AppPressable
                  key={amt}
                  accessibilityLabel={`Select $${amt} deposit`}
                  onPress={() => {
                    void Haptics.selectionAsync()
                    setDepositChoice(amt)
                  }}
                  style={{
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.03)',
                    borderColor: active ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)',
                    borderRadius: 12,
                    borderWidth: 1,
                    paddingVertical: 10,
                  }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text
                    style={[
                      text.bodyStrong,
                      tabular,
                      { color: active ? colors.text : colors.textMuted, fontSize: 13.5 },
                    ]}
                  >
                    {`$${amt}`}
                  </Text>
                </AppPressable>
              )
            })}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <PrimaryButton
            disabled={busy}
            label={`Deposit $${depositChoice} USDC`}
            loading={depositMargin.isPending}
            onPress={() => depositMargin.mutate(depositChoice)}
          />

          {!unifiedOpenPair && withdrawableUsd >= 0.05 ? (
            <SecondaryButton
              disabled={busy}
              label={withdrawMargin.isPending ? 'Withdrawing…' : `Withdraw $${withdrawableUsd.toFixed(2)} to wallet`}
              onPress={() => withdrawMargin.mutate(withdrawableUsd)}
            />
          ) : null}
        </View>
      </GlassModal>

      {/* About Versus Sheet */}
      <GlassModal
        onClose={() => setInfoOpen(false)}
        placement="bottom"
        showClose
        subtitle="Atomic pair trading"
        title="How Versus works"
        visible={infoOpen}
      >
        <Text style={[text.body, { color: colors.textMuted, lineHeight: 21 }]}>
          Go Long one token and Short another in a single Solana transaction. Spread Guard verifies exact lot fills,
          price bounds, and the executed ratio before committing. If either leg misses, both revert together.
        </Text>

        <View
          style={{
            backgroundColor: 'rgba(255,255,255,0.035)',
            borderColor: 'rgba(255,255,255,0.08)',
            borderRadius: 14,
            borderWidth: 1,
            gap: 6,
            padding: 13,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Pilot limits</Text>
            <Text style={[text.caption, tabular, { color: colors.text }]}>
              {`$${liveMarketsQuery.data?.pilotMinMarginPerLegUsd ?? 1}–$${liveMarketsQuery.data?.pilotMaxMarginPerLegUsd ?? 25} / leg`}
            </Text>
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Guard program</Text>
            <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
              {(liveMarketsQuery.data?.guardProgramId ?? 'Ed429Dm9GpSWv').slice(0, 12)}…
            </Text>
          </View>
        </View>

        {versusSandboxEnabled && toggleMode ? (
          <SecondaryButton
            label={mode === 'sandbox' ? 'Switch to Mainnet' : 'Switch to Local Sandbox'}
            onPress={() => {
              setInfoOpen(false)
              toggleMode()
            }}
          />
        ) : null}
      </GlassModal>
    </Screen>
  )
}
