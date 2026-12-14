import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { ArrowUpDown, ChartLine, ChevronDown, ScanSearch, Zap } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { $session } from '@/features/auth/session-store'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { usePracticeActive, usePracticeBook } from '@/features/practice/use-practice'
import { useChart, useToken } from '@/features/token/data-access/use-token'
import { amountOf, pressKey, shareOf } from '@/features/trade/keypad-input'
import { TradeKeypad, type Shortcut } from '@/features/trade/trade-keypad'
import { USDC_MINT, WRAPPED_SOL, type TradeToken } from '@/features/trade/trade-token'
import { useTokenImages } from '@/features/trade/use-token-images'
import { TradeTokenPicker } from '@/features/trade/trade-token-picker'
import { formatChange, formatTokenAmount, formatUsd, formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, TAB_BAR_HEIGHT, tabular, text } from '@/shared/tokens'
import { AnimatedHeaderBg } from '@/shared/ui/animated-header-bg'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton } from '@/shared/ui/button'
import { GLASS_EDGE, GLASS_FILL, glass, GlassFill, GlassSurface, Sheen } from '@/shared/ui/glass'
import { LineChart } from '@/shared/ui/line-chart'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const MIN_USD = 1
const MAX_USD = 10_000
const PERCENTS = [25, 50, 75, 100] as const
const TRADE_HEADER_IMG = require('../../../assets/images/trade-header.jpg') as number

function TokenChip({ label, onPress, token }: { label?: string; onPress?: () => void; token: TradeToken | null }) {
  return (
    <AppPressable
      accessibilityLabel={token ? `Token ${token.symbol}` : (label ?? 'Select token')}
      disabled={!onPress}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          backgroundColor: GLASS_FILL,
          borderColor: GLASS_EDGE,
          borderRadius: radius.pill,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 8,
          height: 46,
          overflow: 'hidden',
          paddingLeft: token ? 5 : 14,
          paddingRight: onPress ? 12 : 16,
        },
        glass.shadow,
      ]}
    >
      <GlassFill blur />
      {token ? <TokenAvatar imageUrl={token.imageUrl} size={34} symbol={token.symbol} /> : null}
      <Text style={[text.bodyStrong, { color: colors.text }]}>{token ? token.symbol : (label ?? 'Select token')}</Text>
      {onPress ? <ChevronDown color={colors.textMuted} size={17} /> : null}
    </AppPressable>
  )
}

function OrderPanel({
  accentEdge,
  children,
  title,
  trailing,
}: {
  accentEdge?: string
  children: React.ReactNode
  title: string
  trailing?: React.ReactNode
}) {
  return (
    <GlassSurface
      radius={24}
      style={{
        borderColor: accentEdge ?? glass.edge,
        gap: 10,
        padding: 16,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 22 }}>
        <Text style={[text.micro, { color: colors.textMuted, letterSpacing: 0.7 }]}>{title.toUpperCase()}</Text>
        {trailing}
      </View>
      {children}
    </GlassSurface>
  )
}

/** Live 1h terminal chart strip for the currently selected token. */
function TradePairChart({ mint, onOpen, symbol }: { mint: string; onOpen: () => void; symbol: string }) {
  const detail = useToken(mint)
  const chart = useChart(mint, '1h')
  const closes = chart.data?.candles.map((c) => c[4]) ?? []
  const times = chart.data?.candles.map((c) => c[0]) ?? []
  const change = detail.data?.change1hPct ?? null
  const up = (change ?? 0) >= 0
  const lineColor = up ? colors.up : colors.down

  return (
    <GlassSurface radius={20} style={{ paddingHorizontal: 14, paddingVertical: 10 }}>
      <AppPressable
        accessibilityLabel={`Open ${symbol} full chart`}
        onPress={onOpen}
        style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <ChartLine color={colors.cyan} size={13} />
            <Text style={[text.micro, { color: colors.textMuted, letterSpacing: 0.6 }]}>{symbol} / USD · 1H</Text>
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
              {detail.data ? formatUsdPrice(detail.data.priceUsd) : '—'}
            </Text>
            {change !== null ? (
              <View
                style={{
                  backgroundColor: up ? colors.upTint : colors.downTint,
                  borderRadius: radius.pill,
                  paddingHorizontal: 7,
                  paddingVertical: 1.5,
                }}
              >
                <Text style={[text.micro, tabular, { color: lineColor, fontFamily: fonts.semibold }]}>
                  {formatChange(change)}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
        {closes.length >= 2 ? (
          <View style={{ height: 38, width: 96 }}>
            <LineChart color={lineColor} times={times} values={closes} />
          </View>
        ) : null}
      </AppPressable>
    </GlassSurface>
  )
}

/**
 * Trade tab: futuristic Web3 swap terminal with live 1h pair preview, Buy/Sell glass panels,
 * tactile keypad, and real Jupiter quote review.
 */
export function TradeFeature() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const wallet = useStore($session)?.user.wallet ?? null
  const practice = usePracticeActive()
  const book = usePracticeBook()
  const portfolio = usePortfolio(wallet)

  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [token, setToken] = useState<TradeToken | null>(null)
  const [typed, setTyped] = useState('')
  const [percent, setPercent] = useState<(typeof PERCENTS)[number]>(50)
  const [picking, setPicking] = useState(false)

  const usdBalance = practice
    ? (book.data?.cashUsd ?? null)
    : (portfolio.data?.holdings.find((h) => h.mint === USDC_MINT)?.valueUsd ?? (portfolio.data ? 0 : null))

  const heldMints = practice
    ? (book.data?.positions ?? []).map((p) => p.mint)
    : (portfolio.data?.holdings ?? []).map((h) => h.mint)
  const images = useTokenImages([USDC_MINT, ...heldMints.slice(0, 19)])
  const usdcToken: TradeToken = {
    balance: null,
    imageUrl: images[USDC_MINT] ?? null,
    mint: USDC_MINT,
    name: 'USD Coin',
    symbol: 'USDC',
  }

  // A token picked before the logos arrived gets its logo as soon as they do.
  const shownToken = token && !token.imageUrl ? { ...token, imageUrl: images[token.mint] ?? null } : token

  const owned = useMemo<TradeToken[]>(() => {
    if (practice) {
      return (book.data?.positions ?? []).map((p) => ({
        balance: p.tokens,
        imageUrl: images[p.mint] ?? null,
        mint: p.mint,
        name: p.symbol,
        symbol: p.symbol,
      }))
    }
    return (portfolio.data?.holdings ?? [])
      .filter((h) => h.mint !== USDC_MINT && h.mint !== WRAPPED_SOL && h.valueUsd > 0)
      .map((h) => ({
        balance: Number(h.balance),
        imageUrl: images[h.mint] ?? null,
        mint: h.mint,
        name: h.name,
        symbol: h.symbol,
      }))
  }, [book.data, images, portfolio.data, practice])

  const amount = amountOf(typed)
  const buyOk =
    side === 'buy' &&
    token !== null &&
    amount >= MIN_USD &&
    amount <= MAX_USD &&
    (!practice || usdBalance === null || amount <= usdBalance)
  const sellOk = side === 'sell' && token !== null

  function selectSide(next: 'buy' | 'sell') {
    if (next === side) return
    setSide(next)
    setToken(null)
    setTyped('')
  }

  function flip() {
    selectSide(side === 'buy' ? 'sell' : 'buy')
  }

  function onShortcut(shortcut: Shortcut) {
    if (shortcut === 'CLEAR') return setTyped('')
    if (usdBalance === null) return
    const pct = shortcut === 'MAX' ? 100 : shortcut === '75%' ? 75 : 50
    setTyped(shareOf(Math.min(usdBalance, MAX_USD), pct))
  }

  function review() {
    if (!token) return
    if (side === 'buy') router.push(ROUTES.review(token.mint, token.symbol, amount))
    else router.push(ROUTES.sell(token.mint, token.symbol, percent))
  }

  const label =
    side === 'buy'
      ? token === null
        ? 'Select a token'
        : amount < MIN_USD
          ? 'Enter Amount'
          : amount > MAX_USD
            ? `Most is $${MAX_USD.toLocaleString('en-US')}`
            : practice && usdBalance !== null && amount > usdBalance
              ? 'Not enough practice cash'
              : `${practice ? 'Practice buy' : 'Review buy'} · ${formatUsd(amount)}`
      : token === null
        ? 'Select a token'
        : `${practice ? 'Practice sell' : 'Review sell'} · ${percent}%`

  return (
    <Screen tabbed>
      <AnimatedHeaderBg
        accentColor={side === 'sell' ? colors.down : colors.accent}
        contentPosition={{ left: '88%', top: '34%' }}
        driftRange={10}
        glowCenter={{ cx: '72%', cy: '44%' }}
        heightOffset={238}
        idPrefix="trade"
        source={TRADE_HEADER_IMG}
        topScrimOpacity={0.62}
      />
      <AppHeader connected={wallet !== null} />
      <PracticeBanner />
      <ScrollView
        bounces={false}
        contentContainerStyle={{
          flexGrow: 1,
          gap: 10,
          paddingBottom: TAB_BAR_HEIGHT + insets.bottom + 14,
          paddingTop: 4,
        }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View
            style={{
              backgroundColor: 'rgba(13,15,19,0.8)',
              borderColor: 'rgba(255,255,255,0.12)',
              borderRadius: radius.pill,
              borderWidth: 1,
              flexDirection: 'row',
              overflow: 'hidden',
              padding: 3,
            }}
          >
            <Sheen strength={0.14} />
            <View
              style={{
                backgroundColor: colors.accent,
                borderRadius: radius.pill,
                paddingHorizontal: 14,
                paddingVertical: 6,
              }}
            >
              <Text style={[text.label, { color: colors.accentInk }]}>Swap</Text>
            </View>
            <AppPressable
              accessibilityLabel="Open Predict"
              onPress={() => router.push(ROUTES.predictHub)}
              style={{ alignItems: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 14, paddingVertical: 6 }}
            >
              <Zap color={colors.violet} size={14} />
              <Text style={[text.label, { color: colors.textMuted }]}>Predict</Text>
            </AppPressable>
            <AppPressable
              accessibilityLabel="Open Trade Lens"
              onPress={() => router.push(ROUTES.lens)}
              style={{ alignItems: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 14, paddingVertical: 6 }}
            >
              <ScanSearch color={colors.accent} size={14} />
              <Text style={[text.label, { color: colors.textMuted }]}>Lens</Text>
            </AppPressable>
          </View>

          <View
            style={{
              backgroundColor: 'rgba(13,15,19,0.8)',
              borderColor: 'rgba(255,255,255,0.12)',
              borderRadius: radius.pill,
              borderWidth: 1,
              flexDirection: 'row',
              overflow: 'hidden',
              padding: 3,
            }}
          >
            <AppPressable
              accessibilityState={{ selected: side === 'buy' }}
              onPress={() => selectSide('buy')}
              style={{
                backgroundColor: side === 'buy' ? colors.upTint : 'transparent',
                borderRadius: radius.pill,
                paddingHorizontal: 12,
                paddingVertical: 5,
              }}
            >
              <Text
                style={[text.micro, { color: side === 'buy' ? colors.up : colors.textMuted, fontFamily: fonts.bold }]}
              >
                BUY
              </Text>
            </AppPressable>
            <AppPressable
              accessibilityState={{ selected: side === 'sell' }}
              onPress={() => selectSide('sell')}
              style={{
                backgroundColor: side === 'sell' ? colors.downTint : 'transparent',
                borderRadius: radius.pill,
                paddingHorizontal: 12,
                paddingVertical: 5,
              }}
            >
              <Text
                style={[
                  text.micro,
                  { color: side === 'sell' ? colors.down : colors.textMuted, fontFamily: fonts.bold },
                ]}
              >
                SELL
              </Text>
            </AppPressable>
          </View>
        </View>

        {token ? (
          <TradePairChart
            mint={token.mint}
            onOpen={() => router.push(ROUTES.token(token.mint))}
            symbol={token.symbol}
          />
        ) : null}

        <View>
          {side === 'buy' ? (
            <>
              <OrderPanel
                accentEdge={typed ? 'rgba(97,238,129,0.28)' : undefined}
                title="You Pay"
                trailing={
                  <AppPressable
                    accessibilityLabel="Use the whole balance"
                    onPress={() => onShortcut('MAX')}
                    style={{
                      backgroundColor: glass.fillQuiet,
                      borderColor: glass.edge,
                      borderRadius: radius.pill,
                      borderWidth: 1,
                      paddingHorizontal: 9,
                      paddingVertical: 2,
                    }}
                  >
                    <Text style={[text.micro, tabular, { color: colors.text, fontFamily: fonts.semibold }]}>
                      {usdBalance === null ? '—' : formatUsd(usdBalance)} · MAX
                    </Text>
                  </AppPressable>
                }
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <TokenChip token={usdcToken} />
                  <Text
                    style={[
                      tabular,
                      { color: typed ? colors.text : colors.textFaint, fontFamily: fonts.bold, fontSize: 36 },
                    ]}
                  >
                    {typed ? `$${typed}` : '$0'}
                  </Text>
                </View>
              </OrderPanel>
              <View style={{ height: 8 }} />
              <OrderPanel title="You Receive">
                <TokenChip onPress={() => setPicking(true)} token={shownToken} />
              </OrderPanel>
            </>
          ) : (
            <>
              <OrderPanel
                accentEdge="rgba(248,98,116,0.26)"
                title="You Sell"
                trailing={
                  token?.balance != null ? (
                    <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                      Bal: {formatTokenAmount(String(token.balance))} {token.symbol}
                    </Text>
                  ) : null
                }
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <TokenChip onPress={() => setPicking(true)} token={shownToken} />
                  <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 36 }]}>
                    {percent}%
                  </Text>
                </View>
              </OrderPanel>
              <View style={{ height: 8 }} />
              <OrderPanel title="You Receive">
                <TokenChip token={usdcToken} />
              </OrderPanel>
            </>
          )}
          <View
            pointerEvents="box-none"
            style={{ alignItems: 'center', left: 0, position: 'absolute', right: 0, top: '54%' }}
          >
            <AppPressable
              accessibilityLabel="Switch between buy and sell"
              onPress={flip}
              style={[
                {
                  alignItems: 'center',
                  backgroundColor: glass.fillDark,
                  borderColor: GLASS_EDGE,
                  borderRadius: 22,
                  borderWidth: 1.5,
                  height: 44,
                  justifyContent: 'center',
                  marginTop: -22,
                  overflow: 'hidden',
                  width: 44,
                },
                glass.shadow,
              ]}
            >
              <GlassFill blur />
              <ArrowUpDown color={colors.accent} size={18} />
            </AppPressable>
          </View>
        </View>

        <View style={{ flex: 1 }} />

        {side === 'buy' ? (
          <TradeKeypad
            disabledShortcuts={usdBalance === null || usdBalance <= 0}
            onKey={(key) => setTyped((t) => pressKey(t, key))}
            onShortcut={onShortcut}
          />
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {PERCENTS.map((p) => (
              <AppPressable
                accessibilityLabel={`Sell ${p} percent`}
                accessibilityState={{ selected: p === percent }}
                key={p}
                onPress={() => setPercent(p)}
                style={{
                  alignItems: 'center',
                  backgroundColor: p === percent ? colors.accentTint : GLASS_FILL,
                  borderColor: p === percent ? colors.accent : GLASS_EDGE,
                  borderRadius: radius.pill,
                  borderWidth: 1.5,
                  height: 52,
                  justifyContent: 'center',
                  overflow: 'hidden',
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <GlassFill blur={p !== percent} strength={p === percent ? 0.14 : 0.22} />
                <Text
                  style={{ color: p === percent ? colors.accent : colors.text, fontFamily: fonts.bold, fontSize: 16 }}
                >
                  {p === 100 ? 'MAX' : `${p}%`}
                </Text>
              </AppPressable>
            ))}
          </View>
        )}
        <PrimaryButton disabled={!(buyOk || sellOk)} label={label} onPress={review} />
      </ScrollView>

      <TradeTokenPicker
        onClose={() => setPicking(false)}
        onPick={(t) => {
          setToken(t)
          setPicking(false)
        }}
        owned={side === 'sell' ? owned : undefined}
        visible={picking}
      />
    </Screen>
  )
}
