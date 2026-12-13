import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import {
  ArrowLeftRight,
  ChartCandlestick,
  FlaskConical,
  QrCode,
  ScanLine,
  Send,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { useTokenImages } from '@/features/trade/use-token-images'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { $practiceOn, setPracticeOn } from '@/features/practice/practice-store'
import { isBackendConfigured } from '@/shared/api/client'
import { formatChange, formatTokenAmount, formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { kv } from '@/shared/storage'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GLASS_EDGE, GLASS_FILL, GlassFill } from '@/shared/ui/glass'
import { FloatingActions } from '@/shared/ui/floating-actions'
import { GroupCard, SectionHeading } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

const PROMO_KEY = 'pulse.practicePromoDismissed'

function Tile({ Icon, label, onPress }: { Icon: LucideIcon; label: string; onPress: () => void }) {
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={onPress}
      style={{ alignItems: 'center', gap: 8 }}
      wrapperStyle={{ flex: 1 }}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: GLASS_FILL,
          borderColor: GLASS_EDGE,
          borderRadius: 22,
          borderWidth: 1,
          height: 60,
          justifyContent: 'center',
          overflow: 'hidden',
          width: 60,
        }}
      >
        <GlassFill blur strength={0.24} />
        <Icon color={colors.text} size={24} strokeWidth={1.7} />
      </View>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
    </AppPressable>
  )
}

function Chip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <AppPressable
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        backgroundColor: active ? colors.text : GLASS_FILL,
        borderColor: active ? colors.text : GLASS_EDGE,
        borderRadius: radius.pill,
        borderWidth: 1,
        overflow: 'hidden',
        paddingHorizontal: 14,
        paddingVertical: 7,
      }}
    >
      {active ? null : <GlassFill />}
      <Text style={[text.label, { color: active ? colors.bg : colors.textMuted }]}>{label}</Text>
    </AppPressable>
  )
}

function Line({
  imageUrl,
  onPress,
  right,
  rightSub,
  rightSubColor,
  sub,
  symbol,
}: {
  imageUrl?: string | null
  onPress: () => void
  right: string
  rightSub: string
  rightSubColor: string
  sub: string
  symbol: string
}) {
  return (
    <AppPressable
      accessibilityLabel={`${symbol}, ${right}`}
      onPress={onPress}
      style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 64, paddingVertical: 8 }}
    >
      <TokenAvatar imageUrl={imageUrl ?? null} size={44} symbol={symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {sub}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{right}</Text>
        <Text style={[text.caption, tabular, { color: rightSubColor }]}>{rightSub}</Text>
      </View>
    </AppPressable>
  )
}

const moveColor = (pct: number | null) =>
  pct === null || pct === 0 ? colors.textMuted : pct > 0 ? colors.up : colors.down

/** Home: your balance, quick actions, a practice-mode nudge, receive, and a short token list. */
export function HomeFeature() {
  const router = useRouter()
  const session = useStore($session)
  const practiceOn = useStore($practiceOn)
  const wallet = session?.user.wallet ?? null
  const synced = session !== null && !session.user.local && isBackendConfigured
  const portfolio = usePortfolio(wallet)
  const topFeed = useFeed('top')
  const trendFeed = useFeed('trending')
  const money = useMoney()
  const [list, setList] = useState<'holdings' | 'top' | 'trending'>('top')
  const [promoGone, setPromoGone] = useState(kv.getBoolean(PROMO_KEY) === true)

  const data = portfolio.data
  const holdingImages = useTokenImages((data?.holdings ?? []).slice(0, 3).map((h) => h.mint))
  const change = data?.change24hPct ?? null
  const up = (data?.change24hUsd ?? 0) >= 0
  const shown = wallet !== null && list === 'holdings' ? 'holdings' : list === 'trending' ? 'trending' : 'top'
  const feed = shown === 'trending' ? trendFeed : topFeed

  function dismissPromo() {
    kv.set(PROMO_KEY, true)
    setPromoGone(true)
  }

  function tryPractice() {
    setPracticeOn(true)
    router.push(ROUTES.trade)
  }

  const receive = () => router.push(wallet ? ROUTES.receive : ROUTES.connect)

  return (
    <Screen tabbed>
      <AppHeader connected={wallet !== null} />
      <PracticeBanner />
      <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 150 }} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 4, paddingTop: 8 }}>
          {wallet === null ? (
            <>
              <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 26, lineHeight: 32 }}>
                See your Solana holdings
              </Text>
              <Text style={[text.body, { color: colors.textMuted }]}>
                Connect a wallet, or look around first. Pulse never holds your keys.
              </Text>
              <View style={{ alignSelf: 'stretch', marginTop: 12 }}>
                <PrimaryButton label="Connect wallet" onPress={() => router.push(ROUTES.connect)} />
              </View>
              <TextButton label="Look up any wallet" onPress={() => router.push(ROUTES.lookup)} />
            </>
          ) : (
            <>
              <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 40, lineHeight: 46 }]}>
                {data ? money(data.totalValueUsd) : '—'}
              </Text>
              <AppPressable
                accessibilityLabel="Open portfolio"
                onPress={() => router.push(ROUTES.portfolio)}
                style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}
              >
                <Text
                  style={[
                    text.bodyStrong,
                    tabular,
                    { color: data && data.change24hUsd !== null ? (up ? colors.up : colors.down) : colors.textMuted },
                  ]}
                >
                  {data && data.change24hUsd !== null
                    ? `${up ? '+' : '−'}${money(Math.abs(data.change24hUsd))} (${formatChange(change)})`
                    : portfolio.isError
                      ? 'Could not load'
                      : data
                        ? 'No change yet'
                        : 'Loading…'}
                </Text>
                <Text style={[text.bodyStrong, { color: colors.textMuted }]}>1D ›</Text>
              </AppPressable>
            </>
          )}
        </View>

        <View style={{ flexDirection: 'row' }}>
          <Tile Icon={ArrowLeftRight} label="Trade" onPress={() => router.push(ROUTES.trade)} />
          <Tile Icon={ChartCandlestick} label="Perps" onPress={() => router.push(ROUTES.perps)} />
          <Tile Icon={ScanLine} label="Scan & Pay" onPress={() => router.push(wallet ? ROUTES.scan : ROUTES.connect)} />
          <Tile Icon={Send} label="Send" onPress={() => router.push(ROUTES.send)} />
        </View>

        {synced && !practiceOn && !promoGone ? (
          <AppPressable
            accessibilityLabel="Try Practice mode"
            onPress={tryPractice}
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface,
              borderRadius: radius.group,
              flexDirection: 'row',
              gap: 14,
              padding: 16,
            }}
          >
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.accentTint,
                borderRadius: 16,
                height: 48,
                justifyContent: 'center',
                width: 48,
              }}
            >
              <FlaskConical color={colors.accent} size={24} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[text.bodyStrong, { color: colors.text }]}>Try Practice mode</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                Trade with $1,000 of practice money at real prices.
              </Text>
            </View>
            <AppPressable
              accessibilityLabel="Dismiss"
              onPress={dismissPromo}
              style={{ height: 36, justifyContent: 'center', width: 36 }}
            >
              <X color={colors.textMuted} size={18} />
            </AppPressable>
          </AppPressable>
        ) : null}

        <View>
          <SectionHeading title="Add funds" />
          <AppPressable
            accessibilityLabel="Receive funds"
            onPress={receive}
            style={{ backgroundColor: colors.surface, borderRadius: radius.group, gap: 14, padding: 18 }}
          >
            <View
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderRadius: 22,
                height: 44,
                justifyContent: 'center',
                width: 44,
              }}
            >
              <QrCode color={colors.text} size={22} />
            </View>
            <View style={{ gap: 2 }}>
              <Text style={[text.bodyStrong, { color: colors.text }]}>Receive funds</Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                Show your QR or share your Pulse ID to get SOL or USDC.
              </Text>
            </View>
          </AppPressable>
        </View>

        <View>
          <SectionHeading href={shown === 'holdings' ? ROUTES.portfolio : ROUTES.markets} title="Tokens" />
          <GroupCard>
            <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 6 }}>
              {wallet !== null ? (
                <Chip active={shown === 'holdings'} label="Holdings" onPress={() => setList('holdings')} />
              ) : null}
              <Chip active={shown === 'top'} label="Top" onPress={() => setList('top')} />
              <Chip active={shown === 'trending'} label="Trending" onPress={() => setList('trending')} />
            </View>
            {shown === 'holdings' ? (
              data && data.holdings.length > 0 ? (
                data.holdings
                  .slice(0, 3)
                  .map((h) => (
                    <Line
                      imageUrl={holdingImages[h.mint] ?? null}
                      key={h.mint}
                      onPress={() => router.push(ROUTES.token(h.mint))}
                      right={money(h.valueUsd)}
                      rightSub={formatChange(h.change24hPct)}
                      rightSubColor={moveColor(h.change24hPct)}
                      sub={`${formatTokenAmount(h.balance)} ${h.symbol}`}
                      symbol={h.symbol}
                    />
                  ))
              ) : (
                <Text style={[text.body, { color: colors.textMuted, paddingVertical: 20, textAlign: 'center' }]}>
                  {portfolio.isPending ? 'Loading…' : 'Nothing held in this wallet yet.'}
                </Text>
              )
            ) : feed.data && feed.data.cards.length > 0 ? (
              feed.data.cards
                .slice(0, 3)
                .map((c) => (
                  <Line
                    imageUrl={c.imageUrl}
                    key={c.mint}
                    onPress={() => router.push(ROUTES.token(c.mint))}
                    right={formatUsdPrice(c.priceUsd)}
                    rightSub={formatChange(c.change1hPct)}
                    rightSubColor={moveColor(c.change1hPct)}
                    sub={c.context}
                    symbol={c.symbol}
                  />
                ))
            ) : (
              <Text style={[text.body, { color: colors.textMuted, paddingVertical: 20, textAlign: 'center' }]}>
                {feed.isError ? 'Could not load tokens.' : 'Loading…'}
              </Text>
            )}
            <TextButton
              label="See all"
              onPress={() => router.push(shown === 'holdings' ? ROUTES.portfolio : ROUTES.markets)}
            />
          </GroupCard>
        </View>

        <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
          Data by CoinGecko · Not financial advice
        </Text>
      </ScrollView>
      <FloatingActions
        primary={{ label: 'Send', onPress: () => router.push(wallet ? ROUTES.send : ROUTES.connect) }}
        secondary={{ label: 'Receive', onPress: receive }}
      />
    </Screen>
  )
}
