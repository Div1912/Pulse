import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { Check, ChevronDown, X } from 'lucide-react-native'
import { useState } from 'react'
import { ActivityIndicator, Linking, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { executeSwap, requestOrder, requestSellOrder } from '@/features/swap/data-access/swap-api'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { isWalletCancel, isNoWalletFound } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import { formatTokenAmount, formatUsd, shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

type Phase =
  | { kind: 'review' }
  | { kind: 'signing' }
  | { kind: 'sending' }
  | { kind: 'done'; signature: string | null }
  | { kind: 'failed'; message: string }

const STALE_AFTER_MS = 10_000

const ASSETS: readonly Choice<'usdc' | 'sol'>[] = [
  { id: 'usdc', label: 'USDC', value: 'usdc' },
  { id: 'sol', label: 'SOL', value: 'sol' },
]

const PERCENTS: readonly Choice<number>[] = [25, 50, 75, 100].map((n) => ({ id: String(n), label: `${n}%`, value: n }))

type ReviewProps =
  | { amountUsd: number; mint: string; side: 'buy'; symbol: string }
  | { mint: string; percent: number; side: 'sell'; symbol: string }

/**
 * S6 Review receipt → wallet → S8 result, in one calm screen. A buy spends USDC or SOL; a sell (S9) sells a share of
 * the holding for USDC or SOL. Pulse adds no fee.
 */
export function SwapFeatureReview(props: ReviewProps) {
  const { mint, side, symbol } = props
  const [percent, setPercent] = useState(props.side === 'sell' ? props.percent : 100)
  const [asset, setAsset] = useState<'usdc' | 'sol'>('usdc')
  const router = useRouter()
  const session = useStore($session)
  const { account, signTransactions } = useMobileWallet()
  const taker = account?.address ?? session?.user.wallet ?? null
  const [phase, setPhase] = useState<Phase>({ kind: 'review' })
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const order = useQuery({
    enabled: taker !== null,
    gcTime: 0,
    queryFn: () =>
      props.side === 'buy'
        ? requestOrder({ amountUsd: props.amountUsd, mint, payWith: asset, taker: taker as string })
        : requestSellOrder({ mint, percent, receiveIn: asset, taker: taker as string }),
    queryKey: ['swap-order', side, mint, props.side === 'buy' ? props.amountUsd : percent, asset, taker],
    refetchOnWindowFocus: false,
    retry: false,
    staleTime: Infinity,
  })

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))
  const data = order.data

  async function confirm() {
    if (!data) return
    setNotice(null)

    // An old quote can be a worse price: get a fresh one first and let the person look at it again.
    if (Date.now() > data.quoteExpiresAt - STALE_AFTER_MS) {
      await order.refetch()
      setNotice('The price moved, so Pulse got a fresh quote. Check it and confirm again.')
      return
    }

    try {
      setPhase({ kind: 'signing' })
      const signed = await signOrderTransaction(data.transaction, signTransactions)
      setPhase({ kind: 'sending' })
      const result = await executeSwap({ requestId: data.requestId, signedTransaction: signed })
      if (result.status === 'success') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        setPhase({ kind: 'done', signature: result.signature })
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
              ? side === 'buy'
                ? `Bought ${formatTokenAmount(data.receiveAmount)} ${symbol}`
                : `Sold ${formatTokenAmount(data.sellAmount ?? '0')} ${symbol}`
              : 'Swap did not go through'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {ok && data
              ? side === 'buy'
                ? `for ${formatUsd(data.amountUsd)}`
                : `for about ${formatUsd(data.amountUsd)}`
              : phase.kind === 'failed'
                ? phase.message
                : ''}
          </Text>
          {ok && phase.kind === 'done' && phase.signature ? (
            <TextButton
              label={`View transaction ${shortAddress(phase.signature, 6, 6)}`}
              onPress={() => void Linking.openURL(`https://solscan.io/tx/${phase.signature}`)}
            />
          ) : null}
        </View>
        <PrimaryButton label="Done" onPress={() => router.replace(ROUTES.discover)} />
      </Screen>
    )
  }

  // ---- Review (S6) ----
  const busy = phase.kind === 'signing' || phase.kind === 'sending'

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>{side === 'buy' ? 'Review buy' : `Sell ${symbol}`}</Text>
        <AppPressable
          accessibilityLabel="Close"
          disabled={busy}
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>

      {taker !== null ? (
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

      {side === 'sell' && taker !== null ? (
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

      {taker === null ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {side === 'buy' ? 'Connect a wallet to buy' : 'Connect a wallet to sell'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            Your wallet signs every trade. Pulse never holds your keys.
          </Text>
          <PrimaryButton
            label="Connect wallet"
            onPress={() => router.push(ROUTES.connect)}
            style={{ alignSelf: 'stretch' }}
          />
        </Centered>
      ) : order.isFetching && !data ? (
        <Centered>
          <ActivityIndicator color={colors.accent} />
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
                    {data.quoteAsset === 'sol' ? `${formatTokenAmount(data.payAmount)} SOL` : formatUsd(data.amountUsd)}
                  </Text>
                  <Text style={[text.caption, { color: colors.textFaint }]}>
                    {data.quoteAsset === 'sol' ? `≈ ${formatUsd(data.amountUsd)}` : 'in USDC'}
                  </Text>
                </View>
                <View style={{ gap: 4 }}>
                  <Text style={[text.caption, { color: colors.textMuted }]}>You receive</Text>
                  <Text style={[text.titleXl, tabular, { color: colors.text }]}>
                    ≈ {formatTokenAmount(data.receiveAmount)} {symbol}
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
                    {data.quoteAsset === 'sol'
                      ? `${formatTokenAmount(data.receiveAmount)} SOL`
                      : formatUsd(data.amountUsd)}
                  </Text>
                  <Text style={[text.caption, { color: colors.textFaint }]}>
                    {data.quoteAsset === 'sol' ? `≈ ${formatUsd(data.amountUsd)}` : 'in USDC'}
                  </Text>
                </View>
              </>
            )}

            <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 12, paddingTop: 16 }}>
              <Row label="Jupiter fee" value={data.feePct === null ? 'Included in price' : `${data.feePct}%`} />
              <Row label="Pulse fee" value="$0.00" />
              <Row label="Network fee" value="Paid in SOL by your wallet" />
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

          <View style={{ gap: 4 }}>
            <PrimaryButton
              label={
                phase.kind === 'signing'
                  ? 'Waiting for your wallet…'
                  : phase.kind === 'sending'
                    ? 'Sending…'
                    : side === 'buy'
                      ? 'Confirm in wallet'
                      : `Sell ${percent === 100 ? 'all' : `${percent}%`} · confirm in wallet`
              }
              loading={busy}
              onPress={() => void confirm()}
            />
            <Text style={[text.caption, { color: colors.textFaint, textAlign: 'center' }]}>
              Not financial advice. Prices can change before the swap lands.
            </Text>
          </View>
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
