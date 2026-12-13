import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { ArrowUpDown, ChevronDown } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { usePracticeActive, usePracticeBook } from '@/features/practice/use-practice'
import { amountOf, pressKey, shareOf } from '@/features/trade/keypad-input'
import { TradeKeypad, type Shortcut } from '@/features/trade/trade-keypad'
import { USDC_MINT, WRAPPED_SOL, type TradeToken } from '@/features/trade/trade-token'
import { useTokenImages } from '@/features/trade/use-token-images'
import { TradeTokenPicker } from '@/features/trade/trade-token-picker'
import { formatTokenAmount, formatUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const MIN_USD = 1
const MAX_USD = 10_000
const PERCENTS = [25, 50, 75, 100] as const

function TokenChip({ label, onPress, token }: { label?: string; onPress?: () => void; token: TradeToken | null }) {
  return (
    <AppPressable
      accessibilityLabel={token ? `Token ${token.symbol}` : (label ?? 'Select token')}
      disabled={!onPress}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface2,
        borderRadius: radius.pill,
        flexDirection: 'row',
        gap: 8,
        height: 48,
        paddingLeft: 6,
        paddingRight: onPress ? 12 : 16,
      }}
    >
      {token ? (
        <TokenAvatar imageUrl={token.imageUrl} size={36} symbol={token.symbol} />
      ) : (
        <View style={{ width: 8 }} />
      )}
      <Text style={[text.bodyStrong, { color: colors.text }]}>{token ? token.symbol : (label ?? 'Select token')}</Text>
      {onPress ? <ChevronDown color={colors.textMuted} size={18} /> : null}
    </AppPressable>
  )
}

function Card({ children, title, trailing }: { children: React.ReactNode; title: string; trailing?: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.group, gap: 12, padding: 16 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 24 }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>{title}</Text>
        {trailing}
      </View>
      {children}
    </View>
  )
}

/**
 * Trade tab: swap USDC for a token (Buy) or a token for USDC (Sell). Pick the token, type or tap the amount, then
 * Review. The review screen shows the real Jupiter quote, and fills a practice book when Practice mode is on.
 */
export function TradeFeature() {
  const router = useRouter()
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

  function flip() {
    setSide((s) => (s === 'buy' ? 'sell' : 'buy'))
    setToken(null)
    setTyped('')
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
      <AppHeader connected={wallet !== null} />
      <PracticeBanner />
      <ScrollView
        bounces={false}
        contentContainerStyle={{ flexGrow: 1, gap: 12, paddingBottom: 8 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 22 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 19 }}>Swap</Text>
          <AppPressable accessibilityLabel="Open Predict" onPress={() => router.push(ROUTES.predictHub)}>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 19 }}>Predict</Text>
          </AppPressable>
        </View>

        <View>
          {side === 'buy' ? (
            <>
              <Card
                title="Pay"
                trailing={
                  <AppPressable accessibilityLabel="Use the whole balance" onPress={() => onShortcut('MAX')}>
                    <Text style={[text.label, tabular, { color: colors.textMuted }]}>
                      {usdBalance === null ? '—' : formatUsd(usdBalance)} Max
                    </Text>
                  </AppPressable>
                }
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <TokenChip token={usdcToken} />
                  <Text
                    style={[
                      tabular,
                      { color: typed ? colors.text : colors.textFaint, fontFamily: fonts.bold, fontSize: 38 },
                    ]}
                  >
                    {typed ? `$${typed}` : '0'}
                  </Text>
                </View>
              </Card>
              <View style={{ height: 8 }} />
              <Card title="Buy">
                <TokenChip onPress={() => setPicking(true)} token={shownToken} />
              </Card>
            </>
          ) : (
            <>
              <Card
                title="Sell"
                trailing={
                  token?.balance != null ? (
                    <Text style={[text.label, tabular, { color: colors.textMuted }]}>
                      {formatTokenAmount(String(token.balance))} {token.symbol}
                    </Text>
                  ) : null
                }
              >
                <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                  <TokenChip onPress={() => setPicking(true)} token={shownToken} />
                  <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 38 }]}>
                    {percent}%
                  </Text>
                </View>
              </Card>
              <View style={{ height: 8 }} />
              <Card title="Receive">
                <TokenChip token={usdcToken} />
              </Card>
            </>
          )}
          <View
            pointerEvents="box-none"
            style={{ alignItems: 'center', left: 0, position: 'absolute', right: 0, top: '50%' }}
          >
            <AppPressable
              accessibilityLabel="Switch between buy and sell"
              onPress={flip}
              style={{
                alignItems: 'center',
                backgroundColor: colors.bg,
                borderColor: colors.surface3,
                borderRadius: 24,
                borderWidth: 3,
                height: 48,
                justifyContent: 'center',
                marginTop: -24,
                width: 48,
              }}
            >
              <ArrowUpDown color={colors.text} size={20} />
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
                  backgroundColor: p === percent ? colors.accentTint : colors.surface,
                  borderColor: p === percent ? colors.accent : 'transparent',
                  borderRadius: radius.pill,
                  borderWidth: 1.5,
                  height: 56,
                  justifyContent: 'center',
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={{ color: p === percent ? colors.accent : colors.text, fontFamily: fonts.bold, fontSize: 17 }}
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
