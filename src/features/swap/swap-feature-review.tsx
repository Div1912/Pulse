import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { ArrowDown, Check, ChevronDown, X } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { useExits } from '@/features/exits/data-access/use-exits'
import { updateLensJournalState } from '@/features/lens/data-access/lens-api'
import { exitText } from '@/features/portfolio/ui/portfolio-ui-row'
import { practiceFill, practiceOrder } from '@/features/practice/practice-api'
import { usePracticeActive } from '@/features/practice/use-practice'
import { executeSwap, requestOrder, requestSellOrder, requestTokenOrder } from '@/features/swap/data-access/swap-api'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { USDC_MINT, WRAPPED_SOL } from '@/features/trade/trade-token'
import { useTokenImages } from '@/features/trade/use-token-images'
import { vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { $walletKind } from '@/features/wallet/seeker-connect'
import { isWalletCancel, isNoWalletFound } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import { formatTokenAmount, formatUsd, formatUsdPrice, shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

type Phase =
  | { kind: 'review' }
  | { kind: 'signing' }
  | { kind: 'sending' }
  | { kind: 'done'; signature: string | null; exits: string | null; outputAmountRaw: string | null }
  | { kind: 'failed'; message: string }

const STALE_AFTER_MS = 10_000

const ASSETS: readonly { id: 'usdc' | 'sol'; label: string }[] = [
  { id: 'usdc', label: 'USDC' },
  { id: 'sol', label: 'SOL' },
]

type ExitMode = 'off' | 'tpsl' | 'trail'
const EXIT_MODES: readonly { id: ExitMode; label: string }[] = [
  { id: 'tpsl', label: 'TP / SL' },
  { id: 'trail', label: 'Trailing' },
  { id: 'off', label: 'Off' },
]
const TP_VALUES = [25, 50, 100, 200] as const
const SL_VALUES = [10, 20, 30, 50] as const
const TRAIL_VALUES = [10, 15, 20, 30] as const
const PERCENTS = [25, 50, 75, 100] as const

type ReviewProps =
  | {
      amountUsd: number
      exactSlPrice?: number
      exactTpPrice?: number
      initialSlPct?: number
      initialTpPct?: number
      lensJournalId?: string
      mint: string
      noExits?: boolean
      payMint?: string
      payPercent?: number
      paySymbol?: string
      side: 'buy'
      symbol: string
    }
  | {
      mint: string
      percent: number
      receiveMint?: string
      receiveSymbol?: string
      side: 'sell'
      symbol: string
    }

/**
 * S6 Review receipt → wallet → S8 result, in one calm screen. Supports USDC/SOL defaults as well as any held token ->
 * any destination token chosen on the Trade tab. Pulse adds no fee.
 */
export function SwapFeatureReview(props: ReviewProps) {
  const { mint, side, symbol } = props
  const [percent, setPercent] = useState(props.side === 'sell' ? props.percent : 100)
  const [asset, setAsset] = useState<'usdc' | 'sol'>('usdc')
  const router = useRouter()
  const session = useStore($session)
  const walletKind = useStore($walletKind)
  const { account, signTransactions } = useMobileWallet()
  const isPulseWallet =
    walletKind === 'pulse' || (session?.user.wallet != null && vaultAddress() === session.user.wallet)
  const taker =
    isPulseWallet || walletKind === 'seeker'
      ? (session?.user.wallet ?? null)
      : (account?.address ?? session?.user.wallet ?? null)
  const [phase, setPhase] = useState<Phase>({ kind: 'review' })
  const [approveOpen, setApproveOpen] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const exactSlPrice = props.side === 'buy' ? (props.exactSlPrice ?? null) : null
  const exactTpPrice = props.side === 'buy' ? (props.exactTpPrice ?? null) : null
  const lensJournalId = props.side === 'buy' ? (props.lensJournalId ?? null) : null
  const syncLensState = (
    decision: 'submitted' | 'confirmed' | 'cancelled' | 'failed' | 'unknown',
    txSignature?: string,
  ) => {
    if (!lensJournalId || !session || session.user.local) return
    void updateLensJournalState(session.token, lensJournalId, {
      decision,
      ...(txSignature ? { txSignature } : {}),
    })
      .then(() => queryClient.invalidateQueries({ queryKey: ['lens-journal'] }))
      .catch(() => undefined)
  }
  const hasExactExits = exactSlPrice !== null || exactTpPrice !== null
  const planHasNoExits = props.side === 'buy' && Boolean(props.noExits) && !hasExactExits
  const exits = useExits()
  const [exitMode, setExitMode] = useState<ExitMode>(planHasNoExits ? 'off' : 'tpsl')
  const [useExactPlan, setUseExactPlan] = useState(hasExactExits)
  const [tpPct, setTpPct] = useState(
    props.side === 'buy' && props.initialTpPct && [25, 50, 100, 200].includes(props.initialTpPct)
      ? props.initialTpPct
      : 50,
  )
  const [slPct, setSlPct] = useState(
    props.side === 'buy' && props.initialSlPct && [10, 20, 30, 50].includes(props.initialSlPct)
      ? props.initialSlPct
      : 20,
  )
  const [trailPct, setTrailPct] = useState(15)
  // Practice mode: same quote and receipt, but the fill goes into the practice book. No wallet, no real money.
  const practice = usePracticeActive()
  const queryClient = useQueryClient()
  const customBuy = !practice && props.side === 'buy' && Boolean(props.payMint)
  const customSell = !practice && props.side === 'sell' && Boolean(props.receiveMint)
  const isCustomSwap = customBuy || customSell
  const isBaseOutput = mint === USDC_MINT || mint === WRAPPED_SOL
  const withExits = !practice && side === 'buy' && !isBaseOutput && exits.signedIn && exitMode !== 'off'

  const order = useQuery({
    enabled: practice || taker !== null,
    gcTime: 0,
    queryFn: () =>
      practice
        ? practiceOrder(
            props.side === 'buy' ? { amountUsd: props.amountUsd, mint, side: 'buy' } : { mint, percent, side: 'sell' },
            session?.token as string,
          )
        : customBuy && props.side === 'buy' && props.payMint
          ? requestTokenOrder({
              inputMint: props.payMint,
              outputMint: mint,
              taker: taker as string,
              ...(props.payPercent ? { percent: props.payPercent } : { amountUsd: props.amountUsd }),
            })
          : customSell && props.side === 'sell' && props.receiveMint
            ? requestTokenOrder({
                inputMint: mint,
                outputMint: props.receiveMint,
                percent,
                taker: taker as string,
              })
            : props.side === 'buy'
              ? requestOrder({ amountUsd: props.amountUsd, mint, payWith: asset, taker: taker as string })
              : requestSellOrder({ mint, percent, receiveIn: asset, taker: taker as string }),
    queryKey: [
      'swap-order',
      side,
      mint,
      props.side === 'buy' ? props.amountUsd : percent,
      props.side === 'buy' ? (props.payMint ?? asset) : (props.receiveMint ?? asset),
      props.side === 'buy' ? props.payPercent : undefined,
      taker,
      practice,
    ],
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: Infinity,
  })

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))
  const data = order.data
  const paySym =
    data?.paySymbol ??
    (props.side === 'buy' ? (props.paySymbol ?? (data?.quoteAsset === 'sol' ? 'SOL' : 'USDC')) : symbol)
  const recSym =
    data?.receiveSymbol ??
    (props.side === 'buy' ? symbol : (props.receiveSymbol ?? (data?.quoteAsset === 'sol' ? 'SOL' : 'USDC')))
  const payMintAddr =
    props.side === 'buy'
      ? (props.payMint ?? (data?.quoteAsset === 'sol' || asset === 'sol' ? WRAPPED_SOL : USDC_MINT))
      : mint
  const recMintAddr =
    props.side === 'buy'
      ? mint
      : (props.receiveMint ?? (data?.quoteAsset === 'sol' || asset === 'sol' ? WRAPPED_SOL : USDC_MINT))
  const tokenImages = useTokenImages([payMintAddr, recMintAddr])

  async function executeRealSwap() {
    if (!data) return
    setApproveOpen(false)
    try {
      setPhase({ kind: 'signing' })
      const signed = await signOrderTransaction(data.transaction, signTransactions)
      setPhase({ kind: 'sending' })
      syncLensState('submitted')
      const result = await executeSwap({ requestId: data.requestId, signedTransaction: signed })
      if (result.status === 'success') {
        syncLensState('confirmed', result.signature ?? undefined)
        // Refresh portfolio & alerts immediately and fire a crisp confirmation notification.
        void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
        void queryClient.refetchQueries({ queryKey: ['portfolio'] })
        void queryClient.invalidateQueries({ queryKey: ['alerts'] })
        notifyLocalTransaction({
          actionLabel: 'View portfolio',
          body:
            side === 'buy'
              ? `Bought ${formatTokenAmount(data.receiveAmount)} ${recSym} for ${formatUsd(data.amountUsd)} on Solana. Your updated balance is live in Portfolio.`
              : `Sold ${formatTokenAmount(data.sellAmount ?? '0')} ${symbol} for ${formatTokenAmount(data.receiveAmount)} ${recSym} on Solana. Your updated balance is live in Portfolio.`,
          id: result.signature,
          mint,
          screen: 'portfolio',
          symbol: side === 'buy' ? recSym : symbol,
          title: side === 'buy' ? `Bought ${recSym}` : `Sold ${symbol}`,
        })
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        let exitsSet: string | null = null
        if (withExits) {
          const levels =
            exitMode === 'trail'
              ? { slPct: null, tpPct: null, trailPct }
              : useExactPlan && hasExactExits
                ? { slPct: null, slPriceUsd: exactSlPrice, tpPct: null, tpPriceUsd: exactTpPrice, trailPct: null }
                : { slPct, tpPct, trailPct: null }
          try {
            const saved = await exits.save.mutateAsync({ mint, ...levels })
            exitsSet = exitText(saved.exits.find((e) => e.mint === mint && e.status === 'active') ?? null)
          } catch {
            exitsSet = 'Exits could not be set. Open the token to set them.'
          }
        }
        setPhase({
          exits: exitsSet,
          kind: 'done',
          outputAmountRaw: result.outputAmountRaw,
          signature: result.signature,
        })
      } else {
        syncLensState(result.status === 'failed' ? 'failed' : 'unknown')
        setPhase({ kind: 'failed', message: result.message ?? 'The swap did not go through.' })
      }
    } catch (error) {
      if (isWalletCancel(error)) {
        syncLensState('cancelled')
        setPhase({ kind: 'review' })
        return
      }
      syncLensState(error instanceof ApiError && error.code === 'timeout' ? 'unknown' : 'failed')
      setPhase({
        kind: 'failed',
        message: isNoWalletFound(error)
          ? 'No wallet app was found on this phone.'
          : error instanceof ApiError
            ? error.message
            : 'Something went wrong. Nothing was spent unless your wallet history shows it.',
      })
    }
  }

  async function confirm() {
    if (!data) return
    setNotice(null)

    // An old quote can be a worse price: get a fresh one first and let the person look at it again.
    if (Date.now() > data.quoteExpiresAt - STALE_AFTER_MS) {
      await order.refetch()
      setNotice('The price moved, so Pulse got a fresh quote. Check it and confirm again.')
      return
    }

    if (practice && session) {
      try {
        setPhase({ kind: 'sending' })
        await practiceFill(data.requestId, session.token)
        void queryClient.invalidateQueries({ queryKey: ['practice'] })
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        setPhase({ exits: null, kind: 'done', outputAmountRaw: null, signature: null })
      } catch (error) {
        setPhase({
          kind: 'failed',
          message: error instanceof ApiError ? error.message : 'The practice trade did not go through.',
        })
      }
      return
    }

    // Local Pulse Wallet: approve right inside Pulse without switching to an external wallet app.
    if (isPulseWallet) {
      setApproveOpen(true)
      return
    }

    await executeRealSwap()
  }

  // ---- Result (S8) ----
  if (phase.kind === 'done' || phase.kind === 'failed') {
    const ok = phase.kind === 'done'
    return (
      <Screen>
        <View style={{ alignItems: 'center', flex: 1, gap: 12, justifyContent: 'center' }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: ok ? colors.accentTint : colors.dangerBg,
              borderRadius: 36,
              height: 72,
              justifyContent: 'center',
              width: 72,
            }}
          >
            {ok ? <Check color={colors.accent} size={36} /> : <X color={colors.dangerFg} size={36} />}
          </View>
          <Text style={[text.title, { color: colors.text, textAlign: 'center' }]}>
            {ok && data
              ? `${practice ? 'Practice: ' : ''}${
                  side === 'buy'
                    ? `Bought ${formatTokenAmount(data.receiveAmount)} ${recSym}`
                    : `Sold ${formatTokenAmount(data.sellAmount ?? '0')} ${symbol}`
                }`
              : 'Swap did not go through'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {ok && data
              ? side === 'buy'
                ? data.paySymbol && data.paySymbol !== 'USDC'
                  ? `for ${formatTokenAmount(data.payAmount)} ${paySym} (≈ ${formatUsd(data.amountUsd)})`
                  : `for ${formatUsd(data.amountUsd)}`
                : data.receiveSymbol && data.receiveSymbol !== 'USDC'
                  ? `for ${formatTokenAmount(data.receiveAmount)} ${recSym} (≈ ${formatUsd(data.amountUsd)})`
                  : `for about ${formatUsd(data.amountUsd)}`
              : phase.kind === 'failed'
                ? phase.message
                : ''}
          </Text>
          {ok && practice ? (
            <Text style={[text.caption, { color: colors.riskyFg, textAlign: 'center' }]}>
              Practice money at live market price. Nothing was signed or sent.
            </Text>
          ) : null}
          {ok && !practice ? (
            <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
              Tokens stay in your wallet and update live in Pulse Portfolio.
            </Text>
          ) : null}
          {ok && phase.kind === 'done' && phase.exits ? (
            <Text style={[text.bodyStrong, { color: colors.accent, textAlign: 'center' }]}>Exits: {phase.exits}</Text>
          ) : null}
          {ok && phase.kind === 'done' && !practice ? (
            <TextButton label="Shadow Swap report in about 17 min" onPress={() => router.push(ROUTES.shadow)} />
          ) : null}
          {ok && phase.kind === 'done' && phase.signature ? (
            <TextButton
              label={`View transaction ${shortAddress(phase.signature, 6, 6)}`}
              onPress={() => void Linking.openURL(`https://solscan.io/tx/${phase.signature}`)}
            />
          ) : null}
        </View>
        <View style={{ gap: 6 }}>
          <PrimaryButton
            label={ok ? 'View in Portfolio' : 'Done'}
            onPress={() => router.replace(ok ? ROUTES.portfolio : ROUTES.discover)}
          />
          {ok ? <TextButton label="Back to Discover" onPress={() => router.replace(ROUTES.discover)} /> : null}
        </View>
      </Screen>
    )
  }

  // ---- Review (S6) ----
  const busy = phase.kind === 'signing' || phase.kind === 'sending'
  const payHeadline =
    side === 'buy'
      ? paySym === 'USDC'
        ? formatUsd(data?.amountUsd ?? 0)
        : `${formatTokenAmount(data?.payAmount ?? '0')} ${paySym}`
      : `${formatTokenAmount(data?.sellAmount ?? '0')} ${symbol}`
  const paySub =
    side === 'buy'
      ? paySym === 'USDC'
        ? 'USDC'
        : `≈ ${formatUsd(data?.amountUsd ?? 0)}`
      : `≈ ${formatUsd(data?.amountUsd ?? 0)}`
  const recHeadline =
    side === 'sell' && recSym === 'USDC'
      ? formatUsd(data?.amountUsd ?? 0)
      : `${formatTokenAmount(data?.receiveAmount ?? '0')} ${recSym}`
  const recSub =
    side === 'sell' && recSym === 'USDC' ? 'USDC · estimated' : `≈ ${formatUsd(data?.amountUsd ?? 0)} · estimated`

  return (
    <Screen>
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
        <Text style={[text.title, { color: colors.text }]}>
          {practice ? 'Practice swap' : side === 'buy' ? 'Review swap' : `Sell ${symbol}`}
        </Text>
        <AppPressable
          accessibilityLabel="Close"
          disabled={busy}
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

      {practice ? (
        <View
          style={{
            backgroundColor: colors.surface,
            borderColor: 'rgba(242,193,78,0.28)',
            borderRadius: 12,
            borderWidth: 1,
            marginBottom: 10,
            paddingHorizontal: 12,
            paddingVertical: 9,
          }}
        >
          <Text style={[text.micro, { color: colors.riskyFg }]}>
            Practice mode · live market price, no real funds move
          </Text>
        </View>
      ) : null}

      {taker !== null && !practice && !isCustomSwap ? (
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 10,
          }}
        >
          <Text style={[text.caption, { color: colors.textMuted }]}>{side === 'buy' ? 'Pay with' : 'Receive in'}</Text>
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 10,
              borderWidth: 1,
              flexDirection: 'row',
              padding: 2,
              width: 140,
            }}
          >
            {ASSETS.map((item) => {
              const active = asset === item.id
              return (
                <AppPressable
                  key={item.id}
                  accessibilityLabel={item.label}
                  onPress={() => {
                    setNotice(null)
                    setAsset(item.id)
                  }}
                  style={{
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                    borderRadius: 8,
                    paddingVertical: 6,
                  }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text style={[text.micro, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                    {item.label}
                  </Text>
                </AppPressable>
              )
            })}
          </View>
        </View>
      ) : null}

      {side === 'sell' && (taker !== null || practice) ? (
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
          {PERCENTS.map((pct) => {
            const active = percent === pct
            return (
              <AppPressable
                key={pct}
                accessibilityLabel={`Sell ${pct}%`}
                onPress={() => {
                  setNotice(null)
                  setPercent(pct)
                }}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface,
                  borderColor: active ? 'rgba(255,255,255,0.22)' : colors.hairline,
                  borderRadius: 10,
                  borderWidth: 1,
                  paddingVertical: 8,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={[text.micro, tabular, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}
                >
                  {`${pct}%`}
                </Text>
              </AppPressable>
            )
          })}
        </View>
      ) : null}

      {taker === null && !practice ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {side === 'buy' ? 'Sign in to swap' : 'Sign in to sell'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            Your wallet signs every trade. Pulse never holds your keys.
          </Text>
          <PrimaryButton label="Sign in" onPress={() => router.push(ROUTES.start)} style={{ alignSelf: 'stretch' }} />
        </Centered>
      ) : order.isFetching && !data ? (
        <Centered>
          <PulseLoader color={colors.accent} />
          <Text style={[text.caption, { color: colors.textMuted }]}>Finding best route…</Text>
        </Centered>
      ) : order.isError || !data ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {side === 'buy' ? 'Can’t swap right now' : 'Can’t sell right now'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {order.error instanceof ApiError ? order.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void order.refetch()} />
        </Centered>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={{ gap: 14, paddingBottom: 16, paddingTop: 2 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Unified Pay -> Receive Card */}
            <View
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: 18,
                borderWidth: 1,
                padding: 16,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
                <TokenAvatar imageUrl={tokenImages[payMintAddr] ?? null} size={38} symbol={paySym} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[text.micro, { color: colors.textMuted }]}>
                    {side === 'buy' ? 'You pay' : 'You sell'}
                  </Text>
                  <Text style={[text.title, tabular, { color: colors.text, fontSize: 24, lineHeight: 28 }]}>
                    {payHeadline}
                  </Text>
                </View>
                <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{paySub}</Text>
              </View>

              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginVertical: 12 }}>
                <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surface2,
                    borderColor: colors.hairline,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    height: 26,
                    justifyContent: 'center',
                    width: 26,
                  }}
                >
                  <ArrowDown color={colors.textMuted} size={13} />
                </View>
                <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
              </View>

              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
                <TokenAvatar imageUrl={tokenImages[recMintAddr] ?? null} size={38} symbol={recSym} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[text.micro, { color: colors.textMuted }]}>You receive</Text>
                  <Text style={[text.title, tabular, { color: colors.text, fontSize: 24, lineHeight: 28 }]}>
                    {recHeadline}
                  </Text>
                </View>
                <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{recSub}</Text>
              </View>
            </View>

            {/* Clean Restrained Auto Exits Card (volatile tokens only) */}
            {side === 'buy' && !isBaseOutput && exits.signedIn && !practice ? (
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
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>Auto exits</Text>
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
                    {EXIT_MODES.map((m) => {
                      const active = exitMode === m.id
                      return (
                        <AppPressable
                          key={m.id}
                          accessibilityLabel={m.label}
                          onPress={() => setExitMode(m.id)}
                          style={{
                            alignItems: 'center',
                            backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                            borderRadius: 8,
                            paddingVertical: 5,
                          }}
                          wrapperStyle={{ flex: 1 }}
                        >
                          <Text
                            style={[text.micro, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}
                          >
                            {m.label}
                          </Text>
                        </AppPressable>
                      )
                    })}
                  </View>
                </View>

                {exitMode === 'tpsl' && useExactPlan && hasExactExits ? (
                  <View style={{ gap: 8 }}>
                    {(() => {
                      const quotedUnitPrice =
                        Number(data.receiveAmount) > 0 ? data.amountUsd / Number(data.receiveAmount) : null
                      const tpImplied =
                        exactTpPrice && quotedUnitPrice && quotedUnitPrice > 0
                          ? ((exactTpPrice - quotedUnitPrice) / quotedUnitPrice) * 100
                          : null
                      const slImplied =
                        exactSlPrice && quotedUnitPrice && quotedUnitPrice > 0
                          ? ((exactSlPrice - quotedUnitPrice) / quotedUnitPrice) * 100
                          : null
                      return (
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <View
                            style={{
                              backgroundColor: colors.surface2,
                              borderColor: 'rgba(92,232,135,0.28)',
                              borderRadius: 12,
                              borderWidth: 1,
                              flex: 1,
                              gap: 2,
                              padding: 10,
                            }}
                          >
                            <Text style={[text.micro, { color: colors.textMuted }]}>Exact take profit</Text>
                            <Text style={[text.bodyStrong, tabular, { color: colors.up, fontSize: 15 }]}>
                              {exactTpPrice ? formatUsdPrice(String(exactTpPrice)) : 'Not set'}
                            </Text>
                            {tpImplied !== null ? (
                              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                                {tpImplied >= 0 ? `+${tpImplied.toFixed(1)}%` : `${tpImplied.toFixed(1)}%`}
                              </Text>
                            ) : null}
                          </View>
                          <View
                            style={{
                              backgroundColor: colors.surface2,
                              borderColor: 'rgba(248,98,116,0.28)',
                              borderRadius: 12,
                              borderWidth: 1,
                              flex: 1,
                              gap: 2,
                              padding: 10,
                            }}
                          >
                            <Text style={[text.micro, { color: colors.textMuted }]}>Exact stop loss</Text>
                            <Text style={[text.bodyStrong, tabular, { color: colors.down, fontSize: 15 }]}>
                              {exactSlPrice ? formatUsdPrice(String(exactSlPrice)) : 'Not set'}
                            </Text>
                            {slImplied !== null ? (
                              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                                {`${slImplied.toFixed(1)}%`}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      )
                    })()}
                    <AppPressable onPress={() => setUseExactPlan(false)} style={{ alignSelf: 'flex-start' }}>
                      <Text style={[text.micro, { color: colors.textFaint }]}>Switch to % presets</Text>
                    </AppPressable>
                  </View>
                ) : exitMode === 'tpsl' ? (
                  <View style={{ gap: 10 }}>
                    <View style={{ gap: 6 }}>
                      <Text style={[text.micro, { color: colors.textMuted }]}>Take profit</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {TP_VALUES.map((v) => {
                          const active = tpPct === v
                          return (
                            <AppPressable
                              key={v}
                              accessibilityLabel={`Take profit +${v}%`}
                              onPress={() => setTpPct(v)}
                              style={{
                                alignItems: 'center',
                                backgroundColor: active ? 'rgba(92,232,135,0.14)' : colors.surface2,
                                borderColor: active ? 'rgba(92,232,135,0.36)' : colors.hairline,
                                borderRadius: 10,
                                borderWidth: 1,
                                paddingVertical: 8,
                              }}
                              wrapperStyle={{ flex: 1 }}
                            >
                              <Text
                                style={[
                                  text.micro,
                                  tabular,
                                  { color: active ? colors.up : colors.textMuted, fontWeight: '600' },
                                ]}
                              >
                                {`+${v}%`}
                              </Text>
                            </AppPressable>
                          )
                        })}
                      </View>
                    </View>

                    <View style={{ gap: 6 }}>
                      <Text style={[text.micro, { color: colors.textMuted }]}>Stop loss</Text>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {SL_VALUES.map((v) => {
                          const active = slPct === v
                          return (
                            <AppPressable
                              key={v}
                              accessibilityLabel={`Stop loss -${v}%`}
                              onPress={() => setSlPct(v)}
                              style={{
                                alignItems: 'center',
                                backgroundColor: active ? 'rgba(248,98,116,0.14)' : colors.surface2,
                                borderColor: active ? 'rgba(248,98,116,0.36)' : colors.hairline,
                                borderRadius: 10,
                                borderWidth: 1,
                                paddingVertical: 8,
                              }}
                              wrapperStyle={{ flex: 1 }}
                            >
                              <Text
                                style={[
                                  text.micro,
                                  tabular,
                                  { color: active ? colors.down : colors.textMuted, fontWeight: '600' },
                                ]}
                              >
                                {`−${v}%`}
                              </Text>
                            </AppPressable>
                          )
                        })}
                      </View>
                    </View>
                  </View>
                ) : exitMode === 'trail' ? (
                  <View style={{ gap: 6 }}>
                    <Text style={[text.micro, { color: colors.textMuted }]}>Trail distance from high</Text>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {TRAIL_VALUES.map((v) => {
                        const active = trailPct === v
                        return (
                          <AppPressable
                            key={v}
                            accessibilityLabel={`Trailing stop ${v}%`}
                            onPress={() => setTrailPct(v)}
                            style={{
                              alignItems: 'center',
                              backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface2,
                              borderColor: active ? 'rgba(255,255,255,0.22)' : colors.hairline,
                              borderRadius: 10,
                              borderWidth: 1,
                              paddingVertical: 8,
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
                              {`${v}%`}
                            </Text>
                          </AppPressable>
                        )
                      })}
                    </View>
                  </View>
                ) : planHasNoExits ? (
                  <Text style={[text.micro, { color: colors.textMuted }]}>
                    No exit set on this plan. This buy executes without automatic TP/SL.
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Unified Fees & Route Details Card */}
            <View
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.hairline,
                borderRadius: 18,
                borderWidth: 1,
                paddingHorizontal: 15,
                paddingVertical: 6,
              }}
            >
              <Row label="Swap fee" value={data.feePct === null ? 'Included' : `${data.feePct}%`} />
              <Row label="Pulse fee" value="$0.00" valueColor={colors.up} />
              <Row
                label="Network fee"
                last={!detailsOpen && data.priorityFeeSol === null}
                value={practice ? 'None' : 'Paid in SOL'}
              />
              {data.priorityFeeSol !== null ? (
                <Row
                  label="Priority fee"
                  last={!detailsOpen}
                  value={`~${data.priorityFeeSol < 0.000001 ? '<0.000001' : data.priorityFeeSol.toPrecision(2)} SOL`}
                />
              ) : null}

              <AppPressable
                accessibilityState={{ expanded: detailsOpen }}
                onPress={() => setDetailsOpen((value) => !value)}
                style={{
                  alignItems: 'center',
                  borderTopColor: colors.hairline,
                  borderTopWidth: 1,
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  minHeight: 40,
                }}
              >
                <Text style={[text.caption, { color: colors.textMuted }]}>Route details</Text>
                <ChevronDown
                  color={colors.textFaint}
                  size={15}
                  style={{ transform: [{ rotate: detailsOpen ? '180deg' : '0deg' }] }}
                />
              </AppPressable>

              {detailsOpen ? (
                <View style={{ paddingBottom: 4 }}>
                  <Row label="Router" value={data.router ?? '—'} />
                  <Row label="Quote price" value={`$${data.jupiterPriceUsd.toPrecision(4)}`} />
                  <Row label="Market price" value={`$${data.coingeckoPriceUsd.toPrecision(4)}`} />
                  <Row
                    label="Price impact"
                    last
                    value={`${data.diffPct >= 0 ? '+' : '−'}${Math.abs(data.diffPct).toFixed(2)}%`}
                  />
                </View>
              ) : null}
            </View>

            {notice ? <Text style={[text.caption, { color: colors.riskyFg }]}>{notice}</Text> : null}
          </ScrollView>

          <View style={{ gap: 8, paddingTop: 4 }}>
            <PrimaryButton
              label={
                practice
                  ? phase.kind === 'sending'
                    ? 'Filling…'
                    : side === 'buy'
                      ? `Practice buy ${formatUsd(data.amountUsd)}`
                      : `Practice sell ${percent === 100 ? 'all' : `${percent}%`}`
                  : phase.kind === 'signing'
                    ? isPulseWallet
                      ? 'Signing…'
                      : 'Confirm in wallet…'
                    : phase.kind === 'sending'
                      ? 'Submitting…'
                      : side === 'buy'
                        ? `Confirm buy · ${formatUsd(data.amountUsd)}`
                        : `Confirm sell · ${percent === 100 ? 'all' : `${percent}%`}`
              }
              loading={busy}
              onPress={() => void confirm()}
            />
            {!practice && !isPulseWallet ? (
              <Text style={[text.micro, { color: colors.textMuted, textAlign: 'center' }]}>
                Opens your connected Solana wallet to sign.
              </Text>
            ) : null}
          </View>

          <GlassModal
            onClose={() => setApproveOpen(false)}
            placement="bottom"
            showClose
            subtitle={taker ? `${shortAddress(taker)} · signs on this device` : 'Signs on this device'}
            title="Confirm swap"
            visible={approveOpen}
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
              <Row label={side === 'buy' ? 'You pay' : 'You sell'} value={payHeadline} />
              <Row label="You receive" value={`≈ ${recHeadline}`} />
              <Row label="Pulse fee" last value="$0.00" valueColor={colors.up} />
            </View>

            <View style={{ gap: 10 }}>
              <PrimaryButton
                label="Approve & sign"
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
                  void executeRealSwap()
                }}
              />
              <SecondaryButton label="Cancel" onPress={() => setApproveOpen(false)} />
            </View>
          </GlassModal>
        </>
      )}
    </Screen>
  )
}

function Row({
  label,
  last,
  value,
  valueColor,
}: {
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
        justifyContent: 'space-between',
        minHeight: 38,
      }}
    >
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.bodyStrong, tabular, { color: valueColor ?? colors.text, fontSize: 13.5 }]}>{value}</Text>
    </View>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      {children}
    </View>
  )
}
