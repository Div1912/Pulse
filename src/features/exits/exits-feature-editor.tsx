import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Activity, BellRing, CheckCircle2, Info, ShieldAlert, TrendingUp, X, Zap } from 'lucide-react-native'
import { useState } from 'react'
import { Alert, ScrollView, Text, View } from 'react-native'

import { useAlerts } from '@/features/alerts/data-access/use-alerts'
import { $session } from '@/features/auth/session-store'
import { cancelJupiterOrder, createJupiterOrder } from '@/features/exits/data-access/jupiter-orders'
import { useExits } from '@/features/exits/data-access/use-exits'
import { isLocalPulseWallet } from '@/features/swap/util/sign-order'
import { useToken } from '@/features/token/data-access/use-token'
import { useWalletSigner } from '@/features/wallet/use-wallet-signer'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton, TextButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { glass, GlassSurface, Sheen } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { showInAppNotification } from '@/shared/ui/in-app-toast'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const STABLE_MINTS = new Set([
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', // USDT
])

const TP: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  ...[25, 50, 100, 200].map((n) => ({ id: String(n), label: `+${n}%`, value: n })),
]
const SL: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  ...[10, 20, 30, 50].map((n) => ({ id: String(n), label: `−${n}%`, value: n })),
]
const TRAIL: readonly Choice<number | null>[] = [
  { id: 'off', label: 'Off', value: null },
  ...[10, 15, 20, 30].map((n) => ({ id: String(n), label: `${n}%`, value: n })),
]

/** S10 Exit editor: take-profit, stop-loss, trailing stop alerts + optional on-chain Jupiter auto-sell order. */
export function ExitsFeatureEditor({ mint, symbol }: { mint: string; symbol: string }) {
  const router = useRouter()
  const { query, remove, save, set, signedIn } = useExits()
  const session = useStore($session)
  const signer = useWalletSigner()
  const [jupBusy, setJupBusy] = useState(false)
  const alerts = useAlerts()
  const token = useToken(mint)
  const current = query.data?.exits.find((e) => e.mint === mint) ?? null
  const active = current?.status === 'active' ? current : null
  const [tp, setTp] = useState<number | null>(active?.tpPct ?? 50)
  const [sl, setSl] = useState<number | null>(active?.slPct ?? 20)
  const [trail, setTrail] = useState<number | null>(active?.trailPct ?? null)

  const isStable = STABLE_MINTS.has(mint) || symbol.toUpperCase() === 'USDC' || symbol.toUpperCase() === 'USDT'
  const rawPrice = token.data ? Number(token.data.priceUsd) : isStable ? 1 : null
  const price = rawPrice !== null && Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null
  const change24h = token.data?.change24hPct ?? null
  const alertsOn = alerts.query.data?.enabled === true
  const inAppWallet = isLocalPulseWallet(session?.user.wallet ?? null)

  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.token(mint)))
  const fail = (error: unknown) =>
    Alert.alert("Couldn't save", error instanceof ApiError ? error.message : 'Please try again.')

  const onchain = active?.orderId ? active : null
  const jupChoice = tp !== null && sl !== null ? { slPct: sl, tpPct: tp } : trail !== null ? { trailPct: trail } : null

  async function jupiter(action: 'create' | 'cancel') {
    if (!session || session.user.local) return
    setJupBusy(true)
    try {
      const args = { mint, pulseToken: session.token, signer, wallet: session.user.wallet }
      const next =
        action === 'create'
          ? jupChoice
            ? await createJupiterOrder({ ...args, amountRaw: null, choice: jupChoice })
            : null
          : await cancelJupiterOrder(args)
      if (next) set(next)
      showInAppNotification({
        body:
          action === 'create'
            ? `Jupiter auto-sell order is live for ${symbol}`
            : `Jupiter order cancelled · ${symbol} returned to your wallet`,
        title: action === 'create' ? `Auto-sell active · ${symbol}` : `Order cancelled · ${symbol}`,
        tone: 'success',
      })
      if (action === 'cancel') close()
    } catch (error) {
      if (!isWalletCancel(error)) fail(error)
    } finally {
      setJupBusy(false)
    }
  }

  const target = (pct: number | null, sign: 1 | -1) =>
    pct === null || price === null ? 'Off' : formatUsdPrice(String(price * (1 + (sign * pct) / 100)))

  return (
    <Screen>
      {/* Clean Header */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <TokenAvatar imageUrl={token.data?.imageUrl ?? null} size={34} symbol={symbol} />
          <View>
            <Text style={[text.title, { color: colors.text, fontSize: 19, lineHeight: 23 }]}>Exits · {symbol}</Text>
            <Text style={[text.micro, { color: colors.textMuted }]}>Take profit, stop loss &amp; trailing guard</Text>
          </View>
        </View>
        <GlassIconButton accessibilityLabel="Close" icon={<X color={colors.text} size={20} />} onPress={close} />
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 14, paddingBottom: 28, paddingTop: 4 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Live Price Hero Card */}
        <GlassSurface radius={20} style={{ padding: 16 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ gap: 2 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <View style={{ backgroundColor: colors.accent, borderRadius: 3, height: 6, width: 6 }} />
                <Text style={[text.micro, { color: colors.textMuted, fontFamily: fonts.bold, letterSpacing: 1 }]}>
                  LIVE PRICE
                </Text>
              </View>
              <Text style={[text.titleXl, tabular, { color: colors.text, fontSize: 30, lineHeight: 36 }]}>
                {price !== null ? formatUsdPrice(String(price)) : token.isPending ? 'Loading…' : 'Unavailable'}
              </Text>
            </View>
            {change24h !== null ? (
              <View
                style={{
                  backgroundColor: change24h >= 0 ? colors.upTint : colors.downTint,
                  borderColor: change24h >= 0 ? 'rgba(92,232,135,0.3)' : 'rgba(248,98,116,0.3)',
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                }}
              >
                <Text
                  style={[
                    text.caption,
                    tabular,
                    { color: change24h >= 0 ? colors.up : colors.down, fontFamily: fonts.bold },
                  ]}
                >
                  {`${formatChange(change24h)} (24h)`}
                </Text>
              </View>
            ) : null}
          </View>
        </GlassSurface>

        {/* Stablecoin Notice (prevents "sell USDC for USDC") */}
        {isStable ? (
          <GlassSurface
            radius={20}
            style={{
              backgroundColor: 'rgba(56,189,248,0.08)',
              borderColor: 'rgba(56,189,248,0.28)',
              gap: 10,
              padding: 16,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <Info color={colors.cyan} size={20} />
              <Text style={[text.bodyStrong, { color: colors.text, flex: 1 }]}>{symbol} is a $1.00 stablecoin</Text>
            </View>
            <Text style={[text.body, { color: colors.textMuted, lineHeight: 20 }]}>
              Take-profit and stop-loss exits are meant for volatile tokens like SOL, JUP, BONK, or WIF — not dollar
              stablecoins.
            </Text>
            <PrimaryButton label="Back to Portfolio" onPress={close} />
          </GlassSurface>
        ) : (
          <>
            {onchain ? (
              <View
                style={{
                  backgroundColor: 'rgba(97,238,129,0.08)',
                  borderColor: 'rgba(97,238,129,0.35)',
                  borderRadius: 20,
                  borderWidth: 1,
                  gap: 10,
                  overflow: 'hidden',
                  padding: 16,
                }}
              >
                <Sheen strength={0.18} />
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                  <CheckCircle2 color={colors.accent} size={18} />
                  <Text style={[text.bodyStrong, { color: colors.accent }]}>Jupiter auto-sell order is live</Text>
                </View>
                <Text style={[text.caption, { color: colors.textMuted, lineHeight: 18 }]}>
                  {onchain.trailPct !== null
                    ? `Automatically sells ${symbol} for USDC if price drops ${onchain.trailPct}% from its peak.`
                    : `Automatically sells ${symbol} for USDC at +${onchain.tpPct}% or −${onchain.slPct}%.`}{' '}
                  Runs on-chain even while Pulse is closed.
                </Text>
                <SecondaryButton
                  disabled={jupBusy}
                  label={
                    jupBusy
                      ? 'Cancelling…'
                      : inAppWallet
                        ? 'Cancel order · approve in Pulse'
                        : 'Cancel order · sign in wallet'
                  }
                  onPress={() => void jupiter('cancel')}
                />
              </View>
            ) : null}

            {current && current.status !== 'active' ? (
              <GlassSurface radius={16} style={{ gap: 4, padding: 14 }}>
                <Text style={[text.bodyStrong, { color: colors.accent }]}>
                  {current.status === 'tp_hit'
                    ? 'Take-profit target was reached'
                    : current.status === 'sl_hit'
                      ? 'Stop-loss target was reached'
                      : 'Trailing stop was triggered'}
                </Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  Set fresh exit levels below if you still hold {symbol}.
                </Text>
              </GlassSurface>
            ) : null}

            {!signedIn ? (
              <GlassSurface radius={18} style={{ gap: 6, padding: 16 }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>Sign in to set exits</Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  Connect your wallet so Pulse can monitor {symbol} and notify you automatically.
                </Text>
              </GlassSurface>
            ) : !alertsOn && !alerts.query.isPending ? (
              <GlassSurface radius={18} style={{ borderColor: 'rgba(97,238,129,0.28)', gap: 10, padding: 16 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                  <BellRing color={colors.accent} size={18} />
                  <Text style={[text.bodyStrong, { color: colors.text }]}>Turn on alerts first</Text>
                </View>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  Pulse watches {symbol} live in the background and sends an instant push notification with 1-tap Sell
                  buttons when your target hits.
                </Text>
                <PrimaryButton
                  label="Turn on live alerts"
                  loading={alerts.turnOn.isPending}
                  onPress={() => alerts.turnOn.mutate(undefined, { onError: fail })}
                />
              </GlassSurface>
            ) : null}

            {/* Unified Exit Targets Card */}
            <GlassSurface radius={20} style={{ gap: 16, padding: 16 }}>
              {/* Take Profit */}
              <View style={{ gap: 10 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: colors.upTint,
                        borderRadius: 9,
                        height: 28,
                        justifyContent: 'center',
                        width: 28,
                      }}
                    >
                      <TrendingUp color={colors.up} size={15} />
                    </View>
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>Take profit</Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: tp !== null ? colors.upTint : colors.surface2,
                      borderRadius: radius.pill,
                      paddingHorizontal: 10,
                      paddingVertical: 3,
                    }}
                  >
                    <Text
                      style={[
                        text.caption,
                        tabular,
                        { color: tp !== null ? colors.up : colors.textFaint, fontFamily: fonts.semibold },
                      ]}
                    >
                      {target(tp, 1)}
                    </Text>
                  </View>
                </View>
                <ChoiceChips choices={TP} onChange={setTp} value={tp} />
              </View>

              <View style={{ backgroundColor: glass.edgeSubtle, height: 1 }} />

              {/* Stop Loss */}
              <View style={{ gap: 10 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: colors.downTint,
                        borderRadius: 9,
                        height: 28,
                        justifyContent: 'center',
                        width: 28,
                      }}
                    >
                      <ShieldAlert color={colors.down} size={15} />
                    </View>
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>Stop loss</Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: sl !== null ? colors.downTint : colors.surface2,
                      borderRadius: radius.pill,
                      paddingHorizontal: 10,
                      paddingVertical: 3,
                    }}
                  >
                    <Text
                      style={[
                        text.caption,
                        tabular,
                        { color: sl !== null ? colors.down : colors.textFaint, fontFamily: fonts.semibold },
                      ]}
                    >
                      {target(sl, -1)}
                    </Text>
                  </View>
                </View>
                <ChoiceChips choices={SL} onChange={setSl} value={sl} />
              </View>

              <View style={{ backgroundColor: glass.edgeSubtle, height: 1 }} />

              {/* Trailing Stop */}
              <View style={{ gap: 10 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    <View
                      style={{
                        alignItems: 'center',
                        backgroundColor: colors.riskyBg,
                        borderRadius: 9,
                        height: 28,
                        justifyContent: 'center',
                        width: 28,
                      }}
                    >
                      <Activity color={colors.riskyFg} size={15} />
                    </View>
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>Trailing stop</Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: trail !== null ? colors.riskyBg : colors.surface2,
                      borderRadius: radius.pill,
                      paddingHorizontal: 10,
                      paddingVertical: 3,
                    }}
                  >
                    <Text
                      style={[
                        text.caption,
                        tabular,
                        { color: trail !== null ? colors.riskyFg : colors.textFaint, fontFamily: fonts.semibold },
                      ]}
                    >
                      {trail === null ? 'Off' : `−${trail}% from high`}
                    </Text>
                  </View>
                </View>
                <ChoiceChips choices={TRAIL} onChange={setTrail} value={trail} />
                <Text style={[text.micro, { color: colors.textFaint, lineHeight: 16 }]}>
                  Tracks the highest price after saving and alerts you if {symbol} pulls back by this %.
                </Text>
              </View>
            </GlassSurface>

            {/* Primary CTA: Free Instant Pulse Price Alerts */}
            <View style={{ gap: 6 }}>
              <PrimaryButton
                disabled={!signedIn || !alertsOn || onchain !== null || (tp === null && sl === null && trail === null)}
                label={active ? `Update ${symbol} exit alerts` : `Save ${symbol} exit alerts`}
                loading={save.isPending}
                onPress={() =>
                  save.mutate(
                    { mint, slPct: sl, tpPct: tp, trailPct: trail },
                    {
                      onError: fail,
                      onSuccess: () => {
                        showInAppNotification({
                          body: `Pulse is watching ${symbol} live · instant alert when target hits`,
                          title: `Exits saved · ${symbol}`,
                          tone: 'success',
                        })
                        close()
                      },
                    },
                  )
                }
              />
              <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
                Free · works for any balance · sends instant push alert with Sell buttons
              </Text>
              {active && !onchain ? (
                <TextButton
                  disabled={remove.isPending}
                  label="Remove exit alerts"
                  onPress={() => remove.mutate(mint, { onError: fail, onSuccess: close })}
                />
              ) : null}
            </View>

            {/* Secondary Option: On-Chain Auto-Sell with Jupiter */}
            {!onchain ? (
              <GlassSurface radius={20} style={{ borderColor: glass.edge, gap: 10, padding: 16 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    <Zap color={colors.cyan} size={17} />
                    <Text style={[text.bodyStrong, { color: colors.text }]}>Auto-sell on-chain (Jupiter)</Text>
                  </View>
                  <View
                    style={{
                      backgroundColor: colors.cyanTint,
                      borderRadius: radius.pill,
                      paddingHorizontal: 8,
                      paddingVertical: 2.5,
                    }}
                  >
                    <Text style={{ color: colors.cyan, fontFamily: fonts.bold, fontSize: 10 }}>MIN $10</Text>
                  </View>
                </View>
                <Text style={[text.caption, { color: colors.textMuted, lineHeight: 18 }]}>
                  {jupChoice === null
                    ? 'Pick both Take-profit & Stop-loss (or a Trailing stop) above to place an automatic on-chain order.'
                    : 'trailPct' in jupChoice
                      ? `Jupiter auto-sells your ${symbol} into USDC if price drops ${jupChoice.trailPct}% from its high — even when your phone is off.`
                      : `Jupiter auto-sells your ${symbol} into USDC at +${jupChoice.tpPct}% or −${jupChoice.slPct}% — even when your phone is off.`}
                </Text>
                <SecondaryButton
                  disabled={!signedIn || jupChoice === null || jupBusy}
                  label={
                    jupBusy
                      ? 'Placing order…'
                      : inAppWallet
                        ? 'Place Jupiter auto-order'
                        : 'Place Jupiter order · sign in wallet'
                  }
                  onPress={() => void jupiter('create')}
                />
              </GlassSurface>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  )
}
