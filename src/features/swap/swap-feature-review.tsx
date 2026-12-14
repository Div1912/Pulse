import { useStore } from '@nanostores/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { Check, ChevronDown, ShieldCheck, X } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, Modal, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { useExits } from '@/features/exits/data-access/use-exits'
import { exitText } from '@/features/portfolio/ui/portfolio-ui-row'
import { practiceFill, practiceOrder } from '@/features/practice/practice-api'
import { usePracticeActive } from '@/features/practice/use-practice'
import { executeSwap, requestOrder, requestSellOrder, requestTokenOrder } from '@/features/swap/data-access/swap-api'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { USDC_MINT, WRAPPED_SOL } from '@/features/trade/trade-token'
import { vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { $walletKind } from '@/features/wallet/seeker-connect'
import { isWalletCancel, isNoWalletFound } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import { formatTokenAmount, formatUsd, shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

type Phase =
  | { kind: 'review' }
  | { kind: 'signing' }
  | { kind: 'sending' }
  | { kind: 'done'; signature: string | null; exits: string | null; outputAmountRaw: string | null }
  | { kind: 'failed'; message: string }

const STALE_AFTER_MS = 10_000

const ASSETS: readonly Choice<'usdc' | 'sol'>[] = [
  { id: 'usdc', label: 'USDC', value: 'usdc' },
  { id: 'sol', label: 'SOL', value: 'sol' },
]

/** Exits set with the buy (plan §04 #3): take-profit + stop-loss, or a trailing stop. */
type ExitMode = 'off' | 'tpsl' | 'trail'
const EXIT_MODES: readonly Choice<ExitMode>[] = [
  { id: 'tpsl', label: 'TP + SL', value: 'tpsl' },
  { id: 'trail', label: 'Trailing', value: 'trail' },
  { id: 'off', label: 'Off', value: 'off' },
]
const pctChoices = (values: readonly number[], sign: string): readonly Choice<number>[] =>
  values.map((n) => ({ id: String(n), label: `${sign}${n}%`, value: n }))
const TP_CHOICES = pctChoices([25, 50, 100, 200], '+')
const SL_CHOICES = pctChoices([10, 20, 30, 50], '−')
const TRAIL_CHOICES = pctChoices([10, 15, 20, 30], '')

const PERCENTS: readonly Choice<number>[] = [25, 50, 75, 100].map((n) => ({ id: String(n), label: `${n}%`, value: n }))

type ReviewProps =
  | {
      amountUsd: number
      initialSlPct?: number
      initialTpPct?: number
      mint: string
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
  const exits = useExits()
  const [exitMode, setExitMode] = useState<ExitMode>('tpsl')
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

  async function executeRealSwap() {
    if (!data) return
    setApproveOpen(false)
    try {
      setPhase({ kind: 'signing' })
      const signed = await signOrderTransaction(data.transaction, signTransactions)
      setPhase({ kind: 'sending' })
      const result = await executeSwap({ requestId: data.requestId, signedTransaction: signed })
      if (result.status === 'success') {
        // Refresh portfolio & alerts immediately and fire a crisp confirmation notification.
        void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
        void queryClient.refetchQueries({ queryKey: ['portfolio'] })
        void queryClient.invalidateQueries({ queryKey: ['alerts'] })
        notifyLocalTransaction({
          body:
            side === 'buy'
              ? `Bought ${formatTokenAmount(data.receiveAmount)} ${recSym} (${formatUsd(data.amountUsd)}) · updated in Pulse Portfolio`
              : `Sold ${formatTokenAmount(data.sellAmount ?? '0')} ${symbol} for ${formatTokenAmount(data.receiveAmount)} ${recSym}`,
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
            exitMode === 'trail' ? { slPct: null, tpPct: null, trailPct } : { slPct, tpPct, trailPct: null }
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
        setPhase({ kind: 'failed', message: result.message ?? 'The swap did not go through.' })
      }
    } catch (error) {
      if (isWalletCancel(error)) {
        setPhase({ kind: 'review' })
        return
      }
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

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>
          {`${practice ? 'Practice · ' : ''}${
            isCustomSwap
              ? side === 'buy'
                ? `Swap ${paySym} → ${symbol}`
                : `Sell ${symbol} → ${recSym}`
              : side === 'buy'
                ? 'Review buy'
                : `Sell ${symbol}`
          }`}
        </Text>
        <AppPressable
          accessibilityLabel="Close"
          disabled={busy}
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>

      {practice ? (
        <View style={{ backgroundColor: colors.riskyBg, borderRadius: radius.card, padding: 12 }}>
          <Text style={[text.caption, { color: colors.riskyFg }]}>
            Practice mode: live market price, practice USDC. No wallet signs and no real money moves.
          </Text>
        </View>
      ) : null}

      {taker !== null && !practice && !isCustomSwap ? (
        <View style={{ gap: 8, paddingTop: 4 }}>
          <Text style={[text.caption, { color: colors.textMuted }]}>{side === 'buy' ? 'Pay with' : 'Receive in'}</Text>
          <ChoiceChips
            choices={ASSETS}
            onChange={(value) => {
              setNotice(null)
              setAsset(value)
            }}
            value={asset}
          />
        </View>
      ) : null}

      {side === 'sell' && (taker !== null || practice) ? (
        <View style={{ paddingTop: 8 }}>
          <ChoiceChips
            choices={PERCENTS}
            onChange={(value) => {
              setNotice(null)
              setPercent(value)
            }}
            value={percent}
          />
        </View>
      ) : null}

      {taker === null && !practice ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {side === 'buy' ? 'Sign in to buy' : 'Sign in to sell'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            Your wallet signs every trade. Pulse never holds your keys.
          </Text>
          <PrimaryButton
            label="Sign up or sign in"
            onPress={() => router.push(ROUTES.start)}
            style={{ alignSelf: 'stretch' }}
          />
        </Centered>
      ) : order.isFetching && !data ? (
        <Centered>
          <PulseLoader color={colors.accent} />
          <Text style={[text.body, { color: colors.textMuted }]}>Getting the best price…</Text>
        </Centered>
      ) : order.isError || !data ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {side === 'buy' ? 'Can’t buy right now' : 'Can’t sell right now'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {order.error instanceof ApiError ? order.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void order.refetch()} />
        </Centered>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ gap: 24, paddingTop: 12 }} showsVerticalScrollIndicator={false}>
            {side === 'buy' ? (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={[text.caption, { color: colors.textMuted }]}>You pay</Text>
                  <Text style={[text.titleXl, tabular, { color: colors.text }]}>
                    {paySym === 'USDC' ? formatUsd(data.amountUsd) : `${formatTokenAmount(data.payAmount)} ${paySym}`}
                  </Text>
                  <Text style={[text.caption, { color: colors.textFaint }]}>
                    {paySym === 'USDC' ? 'in USDC' : `≈ ${formatUsd(data.amountUsd)}`}
                  </Text>
                </View>
                <View style={{ gap: 4 }}>
                  <Text style={[text.caption, { color: colors.textMuted }]}>You receive</Text>
                  <Text style={[text.titleXl, tabular, { color: colors.text }]}>
                    ≈ {formatTokenAmount(data.receiveAmount)} {recSym}
                  </Text>
                </View>
              </>
            ) : (
              <>
                <View style={{ gap: 4 }}>
                  <Text style={[text.caption, { color: colors.textMuted }]}>You sell</Text>
                  <Text style={[text.titleXl, tabular, { color: colors.text }]}>
                    {formatTokenAmount(data.sellAmount ?? '0')} {symbol}
                  </Text>
                </View>
                <View style={{ gap: 4 }}>
                  <Text style={[text.caption, { color: colors.textMuted }]}>You receive</Text>
                  <Text style={[text.titleXl, tabular, { color: colors.text }]}>
                    ≈{' '}
                    {recSym === 'USDC'
                      ? formatUsd(data.amountUsd)
                      : `${formatTokenAmount(data.receiveAmount)} ${recSym}`}
                  </Text>
                  <Text style={[text.caption, { color: colors.textFaint }]}>
                    {recSym === 'USDC' ? 'in USDC' : `≈ ${formatUsd(data.amountUsd)}`}
                  </Text>
                </View>
              </>
            )}

            {side === 'buy' && exits.signedIn && !practice ? (
              <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 10, padding: 16 }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>Exits with this buy</Text>
                <ChoiceChips choices={EXIT_MODES} onChange={setExitMode} value={exitMode} />
                {exitMode === 'tpsl' ? (
                  <>
                    <Text style={[text.caption, { color: colors.textMuted }]}>Take profit</Text>
                    <ChoiceChips choices={TP_CHOICES} onChange={setTpPct} value={tpPct} />
                    <Text style={[text.caption, { color: colors.textMuted }]}>Stop loss</Text>
                    <ChoiceChips choices={SL_CHOICES} onChange={setSlPct} value={slPct} />
                  </>
                ) : exitMode === 'trail' ? (
                  <>
                    <Text style={[text.caption, { color: colors.textMuted }]}>
                      Sell if it falls this far from its high
                    </Text>
                    <ChoiceChips choices={TRAIL_CHOICES} onChange={setTrailPct} value={trailPct} />
                  </>
                ) : null}
                <Text style={[text.micro, { color: colors.textFaint }]}>
                  {exitMode === 'off'
                    ? 'No exits. You can set them later from the token.'
                    : 'Pulse watches the price and alerts you with a ready sell when a level is hit. Measured from the price right after your buy.'}
                </Text>
              </View>
            ) : null}

            <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 12, paddingTop: 16 }}>
              <Row label="Swap fee" value={data.feePct === null ? 'Included in price' : `${data.feePct}%`} />
              <Row label="Pulse fee" value="$0.00" />
              <Row label="Network fee" value={practice ? 'None (practice)' : 'Paid in SOL by your wallet'} />
              {data.priorityFeeSol !== null ? (
                <Row
                  label="Priority fee (fast sell)"
                  value={`≈ ${data.priorityFeeSol < 0.000001 ? '<0.000001' : data.priorityFeeSol.toPrecision(2)} SOL`}
                />
              ) : null}
            </View>

            <AppPressable
              accessibilityState={{ expanded: detailsOpen }}
              onPress={() => setDetailsOpen((value) => !value)}
              style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}
            >
              <Text style={[text.label, { color: colors.textMuted }]}>Details</Text>
              <ChevronDown
                color={colors.textMuted}
                size={16}
                style={{ transform: [{ rotate: detailsOpen ? '180deg' : '0deg' }] }}
              />
            </AppPressable>
            {detailsOpen ? (
              <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 12, padding: 16 }}>
                <Row label="Route" value={data.router ?? '—'} />
                <Row label="Swap price" value={`$${data.jupiterPriceUsd.toPrecision(4)}`} />
                <Row label="Market price" value={`$${data.coingeckoPriceUsd.toPrecision(4)}`} />
                <Row
                  label="Difference"
                  value={`${data.diffPct >= 0 ? '+' : '−'}${Math.abs(data.diffPct).toFixed(2)}% (limit 3%)`}
                />
              </View>
            ) : null}
            {notice ? <Text style={[text.caption, { color: colors.riskyFg }]}>{notice}</Text> : null}
          </ScrollView>

          <View style={{ gap: 6 }}>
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
                      ? 'Signing in Pulse…'
                      : 'Waiting for your wallet…'
                    : phase.kind === 'sending'
                      ? 'Sending…'
                      : side === 'buy'
                        ? withExits
                          ? `Buy ${formatUsd(data.amountUsd)} · ${exitMode === 'trail' ? 'trailing stop on' : 'TP/SL on'}`
                          : `Buy ${formatUsd(data.amountUsd)} · ${isPulseWallet ? 'approve in Pulse' : 'confirm in wallet'}`
                        : `Sell ${percent === 100 ? 'all' : `${percent}%`} · ${isPulseWallet ? 'approve in Pulse' : 'confirm in wallet'}`
              }
              loading={busy}
              onPress={() => void confirm()}
            />
            {!practice && !isPulseWallet ? (
              <Text style={[text.micro, { color: colors.textMuted, textAlign: 'center' }]}>
                External wallet connected — use Pulse Wallet in Account to approve swaps directly inside Pulse.
              </Text>
            ) : null}
            <Text style={[text.caption, { color: colors.textFaint, textAlign: 'center' }]}>
              Not financial advice. Prices can change before the swap lands.
            </Text>
          </View>

          <Modal animationType="fade" onRequestClose={() => setApproveOpen(false)} transparent visible={approveOpen}>
            <View
              style={{
                backgroundColor: 'rgba(0,0,0,0.72)',
                flex: 1,
                justifyContent: 'flex-end',
                padding: 16,
              }}
            >
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: 24,
                  borderWidth: 1,
                  gap: 14,
                  padding: 20,
                }}
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                  <View
                    style={{
                      alignItems: 'center',
                      backgroundColor: colors.accentTint,
                      borderRadius: 20,
                      height: 40,
                      justifyContent: 'center',
                      width: 40,
                    }}
                  >
                    <ShieldCheck color={colors.accent} size={20} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[text.bodyStrong, { color: colors.text }]}>Approve with Pulse Wallet</Text>
                    <Text style={[text.caption, { color: colors.textMuted }]}>
                      {taker ? `${shortAddress(taker)} · signs on this device` : 'Signs on this device'}
                    </Text>
                  </View>
                </View>

                <View style={{ backgroundColor: colors.bg, borderRadius: radius.card, gap: 8, padding: 14 }}>
                  <Row
                    label={side === 'buy' ? 'You pay' : 'You sell'}
                    value={
                      side === 'buy'
                        ? paySym === 'USDC'
                          ? formatUsd(data.amountUsd)
                          : `${formatTokenAmount(data.payAmount)} ${paySym}`
                        : `${formatTokenAmount(data.sellAmount ?? '0')} ${symbol}`
                    }
                  />
                  <Row
                    label="You receive"
                    value={
                      side === 'sell' && recSym === 'USDC'
                        ? `≈ ${formatUsd(data.amountUsd)}`
                        : `≈ ${formatTokenAmount(data.receiveAmount)} ${recSym}`
                    }
                  />
                  <Row label="Destination" value="Your Pulse Portfolio" />
                </View>

                <View style={{ gap: 8 }}>
                  <PrimaryButton
                    label="Approve & Sign Swap"
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
                      void executeRealSwap()
                    }}
                  />
                  <SecondaryButton label="Cancel" onPress={() => setApproveOpen(false)} />
                </View>
              </View>
            </View>
          </Modal>
        </>
      )}
    </Screen>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.body, tabular, { color: colors.text }]}>{value}</Text>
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
