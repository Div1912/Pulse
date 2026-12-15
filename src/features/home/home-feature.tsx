import { Image } from 'expo-image'
import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useFocusEffect, useRouter } from 'expo-router'
import {
  ArrowLeftRight,
  ArrowUpRight,
  ChartCandlestick,
  ChevronRight,
  FlaskConical,
  QrCode,
  ScanLine,
  Send,
  Settings,
  X,
  type LucideIcon,
} from 'lucide-react-native'
import { memo, useCallback, useMemo, useRef, useState } from 'react'
import { Linking, Text, View } from 'react-native'
import Animated, {
  Easing,
  FadeInDown,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { useNews } from '@/features/home/use-news'
import { formatPerpPrice, signedPct } from '@/features/perps/perp-format'
import { fetchPerpMarkets } from '@/features/perps/perps-api'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { $practiceOn, setPracticeOn } from '@/features/practice/practice-store'
import { openDrawer } from '@/features/shell/drawer-store'
import { useTokenImages } from '@/features/trade/use-token-images'
import { isBackendConfigured } from '@/shared/api/client'
import type { NewsItem, NewsTab } from '@/shared/api/types'
import { formatChange, formatTokenAmount, formatUsdPrice, timeAgo } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { kv } from '@/shared/storage'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { AllocationBar } from '@/shared/ui/allocation-bar'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { FloatingActions } from '@/shared/ui/floating-actions'
import {
  $homeHeaderSunk,
  animateHomeDock,
  DOCK_POP_IN_Y,
  DOCK_SPRING,
  DOCK_TUCK_OUT_Y,
  homeDockProgress,
  homeDockScrollY,
  homeDockTarget,
  setHomeDockOpen,
  setHomeHeaderSunk,
} from '@/shared/ui/floating-dock-state'
import { glass, GlassSurface, Sheen } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { GroupCard, SectionHeading } from '@/shared/ui/group-card'
import { HeroFoldCard } from '@/shared/ui/notification-stack'
import { PortfolioCoinsBg } from '@/shared/ui/portfolio-coins-bg'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { SparkMini } from '@/shared/ui/spark-mini'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { VideoHeaderBg } from '@/shared/ui/video-header-bg'
import { useMoney } from '@/shared/use-money'

const PROMO_KEY = 'pulse.practicePromoDismissed'
const POPULAR_PERP_ORDER = ['BTC', 'ETH', 'SOL', 'XRP', 'DOGE', 'SUI', 'HYPE', 'NVDA'] as const

/** Horizontal rounded action card (first card highlighted in Pulse accent, others dark frosted). */
const ActionCard = memo(function ActionCard({
  active = false,
  Icon,
  label,
  onPress,
}: {
  active?: boolean
  Icon: LucideIcon
  label: string
  onPress: () => void
}) {
  const fg = active ? colors.accentInk : colors.text
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          backgroundColor: active ? colors.accent : glass.fillCard,
          borderColor: active ? glass.accentEdge : glass.edgeSubtle,
          borderRadius: 16,
          borderWidth: 1,
          gap: 6,
          height: 70,
          justifyContent: 'center',
          overflow: 'hidden',
          paddingHorizontal: 6,
        },
        active ? glass.accentGlow : glass.shadow,
      ]}
      wrapperStyle={{ flex: 1 }}
    >
      <Sheen strength={active ? 0.24 : 0.14} />
      <Icon color={fg} size={20} strokeWidth={1.9} />
      <Text numberOfLines={1} style={[text.caption, { color: fg, fontFamily: fonts.semibold }]}>
        {label}
      </Text>
    </AppPressable>
  )
})

const Chip = memo(function Chip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <AppPressable
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        backgroundColor: active ? colors.accent : '#18191D',
        borderColor: active ? colors.accent : glass.edgeSubtle,
        borderRadius: radius.pill,
        borderWidth: 1,
        overflow: 'hidden',
        paddingHorizontal: 15,
        paddingVertical: 7,
      }}
    >
      <Text style={[text.label, { color: active ? colors.accentInk : colors.textMuted }]}>{label}</Text>
    </AppPressable>
  )
})

const Line = memo(function Line({
  imageUrl,
  index,
  onPress,
  pct,
  right,
  rightSub,
  sub,
  symbol,
}: {
  imageUrl?: string | null
  index: number
  onPress: () => void
  pct: number | null
  right: string
  rightSub: string
  sub: string
  symbol: string
}) {
  const isUp = pct !== null && pct > 0
  const isDown = pct !== null && pct < 0
  const badgeBg = isUp ? colors.upTint : isDown ? colors.downTint : 'rgba(255,255,255,0.07)'
  const badgeFg = isUp ? colors.up : isDown ? colors.down : colors.textMuted

  return (
    <AppPressable
      accessibilityLabel={`${symbol}, ${right}`}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 10,
        minHeight: 62,
        paddingVertical: 9,
      }}
    >
      <TokenAvatar imageUrl={imageUrl ?? null} size={40} symbol={symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {sub}
        </Text>
      </View>
      <SparkMini changePct={pct} seed={index + symbol.charCodeAt(0)} width={56} />
      <View style={{ alignItems: 'flex-end', gap: 4, minWidth: 74 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{right}</Text>
        <View
          style={{
            backgroundColor: badgeBg,
            borderRadius: radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 2,
          }}
        >
          <Text style={[text.micro, tabular, { color: badgeFg, fontFamily: fonts.semibold }]}>{rightSub}</Text>
        </View>
      </View>
    </AppPressable>
  )
})

const NewsLine = memo(function NewsLine({ item, last }: { item: NewsItem; last: boolean }) {
  const isSolana = item.category === 'solana'
  return (
    <AppPressable
      accessibilityLabel={item.title}
      onPress={() => void Linking.openURL(item.url)}
      style={{
        alignItems: 'center',
        borderBottomColor: last ? 'transparent' : colors.hairline,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 72,
        paddingVertical: 10,
      }}
    >
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <View
            style={{
              backgroundColor: isSolana ? colors.accentTint : 'rgba(255,255,255,0.07)',
              borderRadius: radius.pill,
              paddingHorizontal: 7,
              paddingVertical: 2,
            }}
          >
            <Text
              style={[text.micro, { color: isSolana ? colors.accent : colors.textMuted, fontFamily: fonts.semibold }]}
            >
              {isSolana ? 'Solana' : 'Markets'}
            </Text>
          </View>
          <Text numberOfLines={1} style={[text.micro, { color: colors.textMuted, flexShrink: 1 }]}>
            {`${item.source} · ${timeAgo(item.publishedAt)}`}
          </Text>
        </View>
        <Text numberOfLines={2} style={[text.bodyStrong, { color: colors.text, lineHeight: 20 }]}>
          {item.title}
        </Text>
      </View>
      {item.imageUrl ? (
        <Image
          accessibilityIgnoresInvertColors
          cachePolicy="memory-disk"
          contentFit="cover"
          recyclingKey={item.imageUrl}
          source={{ uri: item.imageUrl }}
          style={{
            backgroundColor: colors.surface2,
            borderColor: glass.edgeSubtle,
            borderRadius: 12,
            borderWidth: 1,
            height: 56,
            width: 56,
          }}
          transition={150}
        />
      ) : (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: glass.edgeSubtle,
            borderRadius: 12,
            borderWidth: 1,
            height: 44,
            justifyContent: 'center',
            width: 44,
          }}
        >
          <ArrowUpRight color={colors.textMuted} size={18} />
        </View>
      )}
    </AppPressable>
  )
})

/** Isolated header balance pill so scroll threshold updates never re-render HomeFeature. */
const SunkBalancePill = memo(function SunkBalancePill({
  balanceText,
  changeText,
  onPress,
  reducedMotion,
  up,
}: {
  balanceText: string
  changeText: string | null
  onPress: () => void
  reducedMotion: boolean
  up: boolean
}) {
  const sunk = useStore($homeHeaderSunk)

  const animStyle = useAnimatedStyle(() => {
    const raw = (homeDockScrollY.value - 115) / 55
    const p = raw < 0 ? 0 : raw > 1 ? 1 : raw
    const smooth = p * p * (3 - 2 * p)
    return {
      opacity: smooth,
      transform: reducedMotion ? [] : [{ translateY: 6 * (1 - smooth) }, { scale: 0.92 + 0.08 * smooth }],
    }
  })

  return (
    <Animated.View pointerEvents={sunk ? 'auto' : 'none'} style={animStyle}>
      <AppPressable
        accessibilityLabel="Scroll to top to unfold balance card"
        onPress={onPress}
        style={{
          alignItems: 'center',
          backgroundColor: '#14161B',
          borderColor: glass.edgeSubtle,
          borderRadius: radius.pill,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 6,
          height: 36,
          paddingHorizontal: 12,
        }}
      >
        <Text style={[text.label, tabular, { color: colors.text }]}>{balanceText}</Text>
        {changeText !== null ? (
          <Text style={[text.micro, tabular, { color: up ? colors.up : colors.down, fontFamily: fonts.semibold }]}>
            {changeText}
          </Text>
        ) : null}
      </AppPressable>
    </Animated.View>
  )
})

/** Home: Pulse logo header, ribbon-wave Portfolio Balance hero, 4 action cards, Deposit, Markets & News. */
export function HomeFeature() {
  const router = useRouter()
  const session = useStore($session)
  const practiceOn = useStore($practiceOn)
  const wallet = session?.user.wallet ?? null
  const synced = session !== null && !session.user.local && isBackendConfigured
  const portfolio = usePortfolio(wallet)
  const topFeed = useFeed('top')
  const trendFeed = useFeed('trending')
  const perpsQuery = useQuery({
    enabled: isBackendConfigured,
    queryFn: fetchPerpMarkets,
    queryKey: ['perp-markets'],
    staleTime: 20_000,
  })
  const popularPerps = useMemo(() => {
    const all = perpsQuery.data?.markets ?? []
    const rank = (sym: string) => {
      const idx = POPULAR_PERP_ORDER.indexOf(sym.toUpperCase() as (typeof POPULAR_PERP_ORDER)[number])
      return idx === -1 ? 999 : idx
    }
    return [...all].sort((a, b) => rank(a.symbol) - rank(b.symbol) || b.volume24hUsd - a.volume24hUsd).slice(0, 6)
  }, [perpsQuery.data?.markets])
  const money = useMoney()
  const [list, setList] = useState<'holdings' | 'top' | 'trending'>('top')
  const [newsTab, setNewsTab] = useState<NewsTab>('all')
  const [showMoreNews, setShowMoreNews] = useState(false)
  const news = useNews(newsTab)
  const [promoGone, setPromoGone] = useState(kv.getBoolean(PROMO_KEY) === true)
  const reducedMotion = Boolean(useReducedMotion())
  const scrollRef = useRef<Animated.ScrollView>(null)
  const sunkTarget = useSharedValue(0)

  useFocusEffect(
    useCallback(() => {
      animateHomeDock(homeDockScrollY.get() > DOCK_POP_IN_Y, reducedMotion)
      return () => {
        animateHomeDock(false, reducedMotion)
      }
    }, [reducedMotion]),
  )

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const y = event.contentOffset.y
      homeDockScrollY.value = y
      if (homeDockTarget.value === 0 && y > DOCK_POP_IN_Y) {
        homeDockTarget.value = 1
        homeDockProgress.value = reducedMotion
          ? withTiming(1, { duration: 120, easing: Easing.out(Easing.quad) })
          : withSpring(1, DOCK_SPRING)
        runOnJS(setHomeDockOpen)(true)
      } else if (homeDockTarget.value === 1 && y < DOCK_TUCK_OUT_Y) {
        homeDockTarget.value = 0
        homeDockProgress.value = reducedMotion
          ? withTiming(0, { duration: 120, easing: Easing.out(Easing.quad) })
          : withSpring(0, DOCK_SPRING)
        runOnJS(setHomeDockOpen)(false)
      }
      if (sunkTarget.value === 0 && y > 135) {
        sunkTarget.value = 1
        runOnJS(setHomeHeaderSunk)(true)
      } else if (sunkTarget.value === 1 && y < 105) {
        sunkTarget.value = 0
        runOnJS(setHomeHeaderSunk)(false)
      }
    },
  })

  const data = portfolio.data
  const holdingImages = useTokenImages((data?.holdings ?? []).slice(0, 6).map((h) => h.mint))
  const change = data?.change24hPct ?? null
  const up = (data?.change24hUsd ?? 0) >= 0
  const showPromo = synced && !practiceOn && !promoGone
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

  const receive = () => router.push(wallet ? ROUTES.receive : ROUTES.start)

  return (
    <Screen
      floating={
        <FloatingActions
          frost
          primary={{
            icon: <Send color={colors.accentInk} size={17} strokeWidth={2.1} />,
            label: 'Send',
            onPress: () => router.push(wallet ? ROUTES.send : ROUTES.start),
          }}
          scrollDocked
          secondary={{
            icon: <ScanLine color={colors.text} size={17} strokeWidth={2} />,
            label: 'Receive',
            onPress: receive,
          }}
        />
      }
      tabbed
    >
      <VideoHeaderBg accentColor={colors.accent} focalY={0.34} heightOffset={240} idPrefix="home" />
      <AppHeader
        connected={wallet !== null}
        sunkRight={
          wallet !== null && data ? (
            <SunkBalancePill
              balanceText={money(data.totalValueUsd)}
              changeText={change !== null ? formatChange(change) : null}
              onPress={() => scrollRef.current?.scrollTo({ animated: true, y: 0 })}
              reducedMotion={reducedMotion}
              up={up}
            />
          ) : null
        }
      />
      <PracticeBanner />
      <Animated.ScrollView
        contentContainerStyle={{ gap: 16, paddingBottom: 175, paddingTop: 2 }}
        onScroll={onScroll}
        overScrollMode="never"
        ref={scrollRef}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        <HeroFoldCard
          endY={-12}
          fadePower={1.25}
          foldEnd={165}
          foldStart={0}
          lag={32}
          minScale={0.86}
          scrollY={homeDockScrollY}
          zIndex={40}
        >
          <Animated.View entering={FadeInDown.duration(260)}>
            <GlassSurface radius={22} strength={0.2} style={{ minHeight: 146, padding: 18 }}>
              <PortfolioCoinsBg dimmed={wallet === null} />
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.micro, { color: colors.textMuted, letterSpacing: 1.4 }]}>PORTFOLIO BALANCE</Text>
                <GlassIconButton
                  accessibilityLabel={wallet !== null ? 'Account settings' : 'Sign in'}
                  icon={<Settings color={colors.text} size={16} strokeWidth={1.9} />}
                  onPress={() => (wallet !== null ? openDrawer() : router.push(ROUTES.start))}
                  size={32}
                />
              </View>

              {wallet === null ? (
                <View style={{ gap: 10, paddingTop: 8 }}>
                  <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 24, lineHeight: 30 }}>
                    Trade Solana with clarity
                  </Text>
                  <Text style={[text.body, { color: colors.textMuted }]}>
                    Sign up or sign in to set up your wallet for live holdings, risk checks and instant exits. Pulse
                    never holds your keys.
                  </Text>
                  <View style={{ gap: 8, paddingTop: 4 }}>
                    <PrimaryButton label="Sign up or sign in" onPress={() => router.push(ROUTES.start)} />
                    <TextButton label="Look up any wallet" onPress={() => router.push(ROUTES.lookup)} />
                  </View>
                </View>
              ) : (
                <View style={{ gap: 10, paddingTop: 6 }}>
                  <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 40, lineHeight: 46 }]}>
                    {data ? money(data.totalValueUsd) : '—'}
                  </Text>
                  <AppPressable
                    accessibilityLabel="Open portfolio"
                    onPress={() => router.push(ROUTES.portfolio)}
                    style={{ alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 10 }}
                  >
                    <View
                      style={{
                        backgroundColor:
                          data && data.change24hUsd !== null ? (up ? colors.upTint : colors.downTint) : '#18191D',
                        borderColor:
                          data && data.change24hUsd !== null
                            ? up
                              ? 'rgba(92,232,135,0.28)'
                              : 'rgba(248,98,116,0.28)'
                            : glass.edgeSubtle,
                        borderRadius: radius.pill,
                        borderWidth: 1,
                        paddingHorizontal: 11,
                        paddingVertical: 4,
                      }}
                    >
                      <Text
                        style={[
                          text.label,
                          tabular,
                          {
                            color:
                              data && data.change24hUsd !== null ? (up ? colors.up : colors.down) : colors.textMuted,
                          },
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
                    </View>
                    <Text style={[text.label, { color: colors.textMuted }]}>24h ›</Text>
                  </AppPressable>
                  {data && data.holdings.length > 0 ? (
                    <AllocationBar holdings={data.holdings} totalUsd={data.totalValueUsd} />
                  ) : null}
                </View>
              )}
            </GlassSurface>
          </Animated.View>
        </HeroFoldCard>

        <HeroFoldCard
          endY={-16}
          fadePower={1.45}
          foldEnd={205}
          foldStart={18}
          lag={12}
          minScale={0.87}
          scrollY={homeDockScrollY}
          zIndex={30}
        >
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <ActionCard active Icon={ArrowLeftRight} label="Trade" onPress={() => router.push(ROUTES.trade)} />
            <ActionCard Icon={ChartCandlestick} label="Perps" onPress={() => router.push(ROUTES.perps)} />
            <ActionCard
              Icon={ScanLine}
              label="Scan & Pay"
              onPress={() => router.push(wallet ? ROUTES.scan : ROUTES.start)}
            />
            <ActionCard Icon={Send} label="Send" onPress={() => router.push(ROUTES.send)} />
          </View>
        </HeroFoldCard>

        {showPromo ? (
          <HeroFoldCard
            endY={-18}
            fadePower={1.45}
            foldEnd={240}
            foldStart={48}
            lag={4}
            minScale={0.88}
            scrollY={homeDockScrollY}
            zIndex={20}
          >
            <GlassSurface radius={18} style={{ padding: 14 }}>
              <AppPressable
                accessibilityLabel="Try Practice mode"
                onPress={tryPractice}
                style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}
              >
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.accentTint,
                    borderColor: 'rgba(97,238,129,0.28)',
                    borderRadius: 12,
                    borderWidth: 1,
                    height: 40,
                    justifyContent: 'center',
                    width: 40,
                  }}
                >
                  <FlaskConical color={colors.accent} size={20} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[text.bodyStrong, { color: colors.text }]}>Try Practice mode</Text>
                  <Text style={[text.caption, { color: colors.textMuted }]}>
                    Trade with $1,000 of practice money at real prices.
                  </Text>
                </View>
                <GlassIconButton
                  accessibilityLabel="Dismiss"
                  icon={<X color={colors.textMuted} size={16} />}
                  onPress={dismissPromo}
                  size={32}
                />
              </AppPressable>
            </GlassSurface>
          </HeroFoldCard>
        ) : null}

        <HeroFoldCard
          endY={-18}
          fadePower={1.45}
          foldEnd={showPromo ? 275 : 235}
          foldStart={showPromo ? 75 : 55}
          lag={0}
          minScale={0.88}
          scrollY={homeDockScrollY}
          zIndex={10}
        >
          <GlassSurface radius={18} style={{ padding: 14 }}>
            <AppPressable
              accessibilityLabel="Receive funds"
              onPress={receive}
              style={{ alignItems: 'center', flexDirection: 'row', gap: 14 }}
            >
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: '#18191D',
                  borderColor: glass.edgeSubtle,
                  borderRadius: 12,
                  borderWidth: 1,
                  height: 42,
                  justifyContent: 'center',
                  width: 42,
                }}
              >
                <QrCode color={colors.text} size={21} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>Deposit & Receive</Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  Show your QR or share your Pulse ID to receive SOL or USDC.
                </Text>
              </View>
              <ChevronRight color={colors.textMuted} size={18} />
            </AppPressable>
          </GlassSurface>
        </HeroFoldCard>

        <View style={{ gap: 6 }}>
          <SectionHeading href={shown === 'holdings' ? ROUTES.portfolio : ROUTES.markets} title="Markets & Watch" />
          <GroupCard style={{ gap: 6 }}>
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
                  .slice(0, 6)
                  .map((h, i) => (
                    <Line
                      imageUrl={holdingImages[h.mint] ?? null}
                      index={i}
                      key={h.mint}
                      onPress={() => router.push(ROUTES.token(h.mint))}
                      pct={h.change24hPct}
                      right={money(h.valueUsd)}
                      rightSub={formatChange(h.change24hPct)}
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
                .slice(0, 6)
                .map((c, i) => (
                  <Line
                    imageUrl={c.imageUrl}
                    index={i}
                    key={c.mint}
                    onPress={() => router.push(ROUTES.token(c.mint))}
                    pct={c.change1hPct}
                    right={formatUsdPrice(c.priceUsd)}
                    rightSub={formatChange(c.change1hPct)}
                    sub={c.context}
                    symbol={c.symbol}
                  />
                ))
            ) : feed.isError ? (
              <Text style={[text.body, { color: colors.textMuted, paddingVertical: 20, textAlign: 'center' }]}>
                Could not load tokens.
              </Text>
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                <PulseLoader color={colors.accent} />
              </View>
            )}
            <View style={{ paddingTop: 6 }}>
              <TextButton
                label="Explore all tokens"
                onPress={() => router.push(shown === 'holdings' ? ROUTES.portfolio : ROUTES.markets)}
              />
            </View>
          </GroupCard>
        </View>

        <View style={{ gap: 6 }}>
          <SectionHeading href={ROUTES.perps} title="Popular Perps" />
          <GroupCard style={{ gap: 4 }}>
            {popularPerps.length > 0 ? (
              popularPerps.map((m, i) => (
                <Line
                  imageUrl={m.imageUrl}
                  index={i + 20}
                  key={m.symbol}
                  onPress={() => router.push(ROUTES.perp(m.symbol))}
                  pct={m.change24hPct}
                  right={formatPerpPrice(m.markPrice)}
                  rightSub={signedPct(m.change24hPct)}
                  sub={`Perp · up to ${m.maxLeverage}x`}
                  symbol={m.symbol}
                />
              ))
            ) : perpsQuery.isError ? (
              <Text style={[text.body, { color: colors.textMuted, paddingVertical: 18, textAlign: 'center' }]}>
                Could not load perps right now.
              </Text>
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: 18 }}>
                <PulseLoader color={colors.accent} />
              </View>
            )}
            <View style={{ paddingTop: 6 }}>
              <TextButton label="Explore all perps" onPress={() => router.push(ROUTES.perps)} />
            </View>
          </GroupCard>
        </View>

        <View style={{ gap: 6 }}>
          <SectionHeading title="News" />
          <GroupCard style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 6 }}>
              <Chip
                active={newsTab === 'all'}
                label="All"
                onPress={() => {
                  setNewsTab('all')
                  setShowMoreNews(false)
                }}
              />
              <Chip
                active={newsTab === 'solana'}
                label="Solana"
                onPress={() => {
                  setNewsTab('solana')
                  setShowMoreNews(false)
                }}
              />
              <Chip
                active={newsTab === 'markets'}
                label="Markets"
                onPress={() => {
                  setNewsTab('markets')
                  setShowMoreNews(false)
                }}
              />
            </View>
            {news.data && news.data.items.length > 0 ? (
              (() => {
                const visible = news.data.items.slice(0, showMoreNews ? 10 : 4)
                return (
                  <>
                    {visible.map((item, idx) => (
                      <NewsLine item={item} key={item.id} last={idx === visible.length - 1} />
                    ))}
                    {news.data.items.length > 4 ? (
                      <View style={{ paddingTop: 6 }}>
                        <TextButton
                          label={showMoreNews ? 'Show less' : 'More news'}
                          onPress={() => setShowMoreNews((prev) => !prev)}
                        />
                      </View>
                    ) : null}
                  </>
                )
              })()
            ) : news.isError ? (
              <View style={{ alignItems: 'center', gap: 6, paddingVertical: 16 }}>
                <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
                  Could not load news right now.
                </Text>
                <TextButton label="Try again" onPress={() => void news.refetch()} />
              </View>
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: 20 }}>
                <PulseLoader color={colors.accent} />
              </View>
            )}
          </GroupCard>
        </View>

        <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
          Data by CoinGecko · Not financial advice
        </Text>
      </Animated.ScrollView>
    </Screen>
  )
}
