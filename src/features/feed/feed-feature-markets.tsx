import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import {
  ArrowUpRight,
  Compass,
  Link2,
  Search,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react-native'
import { memo, useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { useTokenSearch } from '@/features/feed/data-access/use-token-search'
import { $screenerFilter, applyClientScreener, isScreenerActive } from '@/features/feed/screener-store'
import { ScreenerSheet } from '@/features/feed/ui/screener-sheet'
import { useWatchlist } from '@/features/feed/watchlist-store'
import {
  addRecentSearch,
  clearRecentSearches,
  POPULAR_SOLANA_SEARCHES,
  readRecentSearches,
} from '@/features/feed/util/elastic-search'
import { FeedRow } from '@/features/feed/ui/feed-ui-row'
import { FEED_TABS, FeedTabs } from '@/features/feed/ui/feed-ui-tabs'
import { MarketsHeaderBg } from '@/features/feed/ui/markets-header-bg'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { ApiError } from '@/shared/api/client'
import { looksLikeSolanaLink, resolveSolanaLink } from '@/shared/api/resolve-link'
import type { FeedCard, FeedTab } from '@/shared/api/types'
import { formatChange, formatUsdPrice, shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { TextButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { PulseRefresh, renderPulseRefreshScroll } from '@/shared/ui/pulse-refresh'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const MoverCard = memo(function MoverCard({
  badgeLabel,
  card,
  kind,
  onPress,
}: {
  badgeLabel: string
  card: FeedCard
  kind: 'gainer' | 'loser'
  onPress: (card: FeedCard) => void
}) {
  const accent = kind === 'gainer' ? colors.up : colors.down
  const Icon = kind === 'gainer' ? TrendingUp : TrendingDown

  return (
    <AppPressable
      accessibilityLabel={`${badgeLabel}: ${card.symbol}`}
      onPress={() => onPress(card)}
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 16,
        borderWidth: 1,
        gap: 8,
        padding: 12,
      }}
      wrapperStyle={{ flex: 1 }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
          <Icon color={accent} size={13} />
          <Text style={[text.micro, { color: colors.textMuted, fontFamily: fonts.medium }]}>{badgeLabel}</Text>
        </View>
        <Text style={[text.micro, tabular, { color: accent, fontFamily: fonts.semibold }]}>
          {formatChange(card.change1hPct)}
        </Text>
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        <TokenAvatar imageUrl={card.imageUrl} size={28} symbol={card.symbol} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
            {card.symbol}
          </Text>
          <Text numberOfLines={1} style={[text.micro, tabular, { color: colors.textMuted }]}>
            {formatUsdPrice(card.priceUsd)}
          </Text>
        </View>
      </View>
    </AppPressable>
  )
})

/** Markets tab: search, category filters, 1h mover spotlight, and risk-checked Solana token list. */
export function FeedFeatureMarkets() {
  const router = useRouter()
  const session = useStore($session)
  const params = useLocalSearchParams<{ tab?: string }>()
  const asked = FEED_TABS.find((t) => t.id === params.tab)?.id ?? null
  const [choice, setChoice] = useState<{ from: string | undefined; tab: FeedTab }>({
    from: params.tab,
    tab: asked ?? 'top',
  })
  if (params.tab !== choice.from) setChoice({ from: params.tab, tab: asked ?? choice.tab })
  const tab = choice.tab
  const setTab = (next: FeedTab) => setChoice((c) => ({ ...c, tab: next }))
  const [query, setQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [screenerOpen, setScreenerOpen] = useState(false)
  const screener = useStore($screenerFilter)
  const screenerActive = isScreenerActive(screener)
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches())
  const feed = useFeed(tab)
  const watchlist = useWatchlist(tab === 'watchlist')
  const trimmedQuery = query.trim()
  const isExternalLink = looksLikeSolanaLink(trimmedQuery)
  const linkResolve = useQuery({
    enabled: isExternalLink,
    queryFn: () => resolveSolanaLink(trimmedQuery),
    queryKey: ['markets-resolve-link', trimmedQuery],
    retry: false,
    staleTime: 60_000,
  })
  const search = useTokenSearch(isExternalLink ? '' : query, feed.data?.cards)
  const searching = search.active || isExternalLink
  const signedIn = session !== null

  const openToken = useCallback(
    (card: FeedCard) => {
      if (query.trim().length > 0) setRecentSearches(addRecentSearch(card.symbol))
      router.push(ROUTES.token(card.mint))
    },
    [query, router],
  )
  const renderCard = useCallback(
    ({ index, item }: { index: number; item: FeedCard }) => (
      <FeedRow
        card={item}
        index={index}
        onPress={openToken}
        onToggleStar={watchlist.toggle}
        starred={watchlist.mints.includes(item.mint)}
      />
    ),
    [openToken, watchlist.mints, watchlist.toggle],
  )

  const cards = useMemo(() => {
    const base = searching ? search.cards : tab === 'watchlist' ? watchlist.cards : (feed.data?.cards ?? [])
    return searching ? base : applyClientScreener(base, screener)
  }, [feed.data?.cards, screener, search.cards, searching, tab, watchlist.cards])

  const movers = useMemo(() => {
    if (searching || cards.length < 3) return null
    const withChange = cards.filter((c) => c.change1hPct !== null)
    if (withChange.length < 2) return null
    const sorted = [...withChange].sort((a, b) => (b.change1hPct ?? 0) - (a.change1hPct ?? 0))
    const gainer = sorted[0]
    const loser = sorted[sorted.length - 1]
    if (!gainer || !loser || gainer.mint === loser.mint) return null
    return { gainer, loser }
  }, [cards, searching])

  return (
    <Screen tabbed>
      <MarketsHeaderBg heightOffset={searching ? 186 : 236} />
      <AppHeader connected={signedIn} />
      <PracticeBanner />
      <View style={{ gap: 10, paddingBottom: 10 }}>
        {searching ? null : (
          <View style={{ paddingHorizontal: 2, paddingTop: 2 }}>
            <Text style={[text.title, { color: colors.text, fontSize: 22, lineHeight: 28 }]}>Explore markets</Text>
          </View>
        )}
        <GlassSurface
          radius={16}
          style={{
            backgroundColor: 'rgba(13,15,19,0.78)',
            borderColor: 'rgba(255,255,255,0.12)',
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, height: 44, paddingHorizontal: 14 }}>
            <Search color={colors.textMuted} size={17} />
            <TextInput
              accessibilityLabel="Search tokens"
              autoCapitalize="none"
              autoCorrect={false}
              onBlur={() => setSearchFocused(false)}
              onChangeText={setQuery}
              onFocus={() => setSearchFocused(true)}
              onSubmitEditing={() => {
                if (linkResolve.data?.mint) {
                  router.push(ROUTES.token(linkResolve.data.mint))
                } else if (search.cards.length > 0) {
                  openToken(search.cards[0]!)
                }
              }}
              placeholder="Search SOL, paste DexScreener link, or mint"
              placeholderTextColor={colors.textFaint}
              returnKeyType="search"
              style={[text.body, { color: colors.text, flex: 1, paddingVertical: 0 }]}
              value={query}
            />
            {search.fetchingRemote ? <ActivityIndicator color={colors.textMuted} size="small" /> : null}
            {query.length > 0 ? (
              <AppPressable accessibilityLabel="Clear search" onPress={() => setQuery('')} style={{ padding: 4 }}>
                <X color={colors.textMuted} size={16} />
              </AppPressable>
            ) : null}
          </View>
        </GlassSurface>

        {/* Binance-style quick search suggestions when search bar is focused & empty */}
        {searchFocused && !searching ? (
          <View style={{ gap: 8 }}>
            {recentSearches.length > 0 ? (
              <View style={{ gap: 6 }}>
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingHorizontal: 2,
                  }}
                >
                  <Text style={[text.micro, { color: colors.textMuted }]}>Recent</Text>
                  <AppPressable
                    accessibilityLabel="Clear recent searches"
                    onPress={() => setRecentSearches(clearRecentSearches())}
                  >
                    <Text style={[text.micro, { color: colors.textFaint }]}>Clear</Text>
                  </AppPressable>
                </View>
                <ScrollView
                  contentContainerStyle={{ gap: 6 }}
                  horizontal
                  keyboardShouldPersistTaps="always"
                  showsHorizontalScrollIndicator={false}
                >
                  {recentSearches.map((item) => (
                    <AppPressable
                      key={item}
                      onPress={() => setQuery(item)}
                      style={{
                        backgroundColor: colors.surface,
                        borderColor: colors.hairline,
                        borderRadius: 10,
                        borderWidth: 1,
                        paddingHorizontal: 11,
                        paddingVertical: 6,
                      }}
                    >
                      <Text style={[text.micro, { color: colors.text, fontWeight: '600' }]}>{item}</Text>
                    </AppPressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
            <View style={{ gap: 6 }}>
              <Text style={[text.micro, { color: colors.textMuted, paddingHorizontal: 2 }]}>Popular on Solana</Text>
              <ScrollView
                contentContainerStyle={{ gap: 6 }}
                horizontal
                keyboardShouldPersistTaps="always"
                showsHorizontalScrollIndicator={false}
              >
                {POPULAR_SOLANA_SEARCHES.map((sym) => (
                  <AppPressable
                    key={sym}
                    onPress={() => setQuery(sym)}
                    style={{
                      backgroundColor: colors.surface,
                      borderColor: colors.hairline,
                      borderRadius: 10,
                      borderWidth: 1,
                      paddingHorizontal: 11,
                      paddingVertical: 6,
                    }}
                  >
                    <Text style={[text.micro, { color: colors.text, fontWeight: '600' }]}>{sym}</Text>
                  </AppPressable>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : null}
        {searching ? null : (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <FeedTabs onChange={setTab} value={tab} />
            </View>
            <GlassIconButton
              accessibilityLabel="Screener filters"
              icon={<SlidersHorizontal color={screenerActive ? colors.accent : colors.text} size={18} />}
              onPress={() => setScreenerOpen(true)}
              size={40}
              style={{
                backgroundColor: screenerActive ? colors.accentTint : 'rgba(13,15,19,0.78)',
                borderColor: screenerActive ? colors.accent : 'rgba(255,255,255,0.12)',
              }}
            />
            <GlassIconButton
              accessibilityLabel="Explore all markets"
              icon={<Compass color={colors.text} size={19} />}
              onPress={() => router.push(ROUTES.explore)}
              size={40}
              style={{
                backgroundColor: 'rgba(13,15,19,0.78)',
                borderColor: 'rgba(255,255,255,0.12)',
              }}
            />
          </View>
        )}
      </View>

      <View style={{ flex: 1 }}>
        {isExternalLink ? (
          <View style={{ paddingTop: 6 }}>
            {linkResolve.isFetching ? (
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: 14,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 10,
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                }}
              >
                <ActivityIndicator color={colors.accent} size="small" />
                <Text style={[text.caption, { color: colors.textMuted }]}>Resolving Solana link…</Text>
              </View>
            ) : linkResolve.data ? (
              <AppPressable
                accessibilityLabel={`Open ${linkResolve.data.symbol}`}
                onPress={() => router.push(ROUTES.token(linkResolve.data.mint))}
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surface,
                  borderColor: colors.accentTint,
                  borderRadius: 14,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 10,
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                }}
              >
                <Link2 color={colors.accent} size={18} />
                <View style={{ flex: 1 }}>
                  <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>
                    Open {linkResolve.data.symbol} ({linkResolve.data.name})
                  </Text>
                  <Text style={[text.micro, { color: colors.textMuted }]}>
                    Resolved from {linkResolve.data.source} · {shortAddress(linkResolve.data.mint)}
                  </Text>
                </View>
                <ArrowUpRight color={colors.accent} size={18} />
              </AppPressable>
            ) : linkResolve.isError ? (
              <View
                style={{
                  backgroundColor: colors.dangerBg,
                  borderRadius: 14,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                }}
              >
                <Text style={[text.caption, { color: colors.dangerFg }]}>
                  Could not find a Solana token in that link. Try a DexScreener, Birdeye, pump.fun, or jup.ag URL.
                </Text>
              </View>
            ) : null}
          </View>
        ) : (
            searching
              ? search.waiting && cards.length === 0
              : tab === 'watchlist'
                ? watchlist.cardsQuery.isPending && watchlist.mints.length > 0
                : feed.isPending
          ) ? (
          <Centered>
            <PulseLoader color={colors.accent} />
          </Centered>
        ) : !searching && tab !== 'watchlist' && feed.isError && cards.length === 0 ? (
          <Centered>
            <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
              {"Couldn't load markets"}
            </Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {feed.error instanceof ApiError ? feed.error.message : 'Please try again.'}
            </Text>
            <TextButton label="Try again" onPress={() => void feed.refetch()} />
          </Centered>
        ) : cards.length === 0 ? (
          <Centered>
            <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
              {searching
                ? `No token found for “${query.trim()}”`
                : tab === 'watchlist'
                  ? 'Your watchlist is empty'
                  : tab === 'smart'
                    ? 'No tracked smart wallet holdings right now'
                    : 'Nothing here right now'}
            </Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {searching
                ? 'Try the symbol, name, or Solana mint address.'
                : tab === 'watchlist'
                  ? 'Tap the star on any token to track its live price here.'
                  : 'Pull down to refresh.'}
            </Text>
          </Centered>
        ) : (
          <PulseRefresh
            onRefresh={() => void (tab === 'watchlist' ? watchlist.cardsQuery.refetch() : feed.refetch())}
            refreshing={tab === 'watchlist' ? watchlist.cardsQuery.isRefetching : feed.isRefetching}
          >
            <FlashList
              contentContainerStyle={{ paddingBottom: 112, paddingTop: 4 }}
              data={cards}
              drawDistance={500}
              keyExtractor={(card) => card.mint}
              ListHeaderComponent={
                <View style={{ gap: 10, paddingBottom: 8 }}>
                  {!searching && tab === 'smart' ? (
                    <TextButton
                      label="View smart wallets by profit"
                      onPress={() => router.push(ROUTES.smartMoney)}
                      style={{ alignSelf: 'flex-start' }}
                    />
                  ) : null}
                  {movers ? (
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <MoverCard badgeLabel="1h leader" card={movers.gainer} kind="gainer" onPress={openToken} />
                      <MoverCard
                        badgeLabel={(movers.loser.change1hPct ?? 0) < 0 ? '1h dip' : 'Runner up'}
                        card={movers.loser}
                        kind={(movers.loser.change1hPct ?? 0) < 0 ? 'loser' : 'gainer'}
                        onPress={openToken}
                      />
                    </View>
                  ) : null}
                  <View
                    style={{
                      alignItems: 'center',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      paddingHorizontal: 4,
                    }}
                  >
                    <Text style={[text.micro, { color: colors.textMuted }]}>{searching ? 'Results' : 'Tokens'}</Text>
                    <Text style={[text.micro, { color: colors.textFaint }]}>Price · 1h</Text>
                  </View>
                </View>
              }
              keyboardShouldPersistTaps="handled"
              renderItem={renderCard}
              renderScrollComponent={renderPulseRefreshScroll}
              showsVerticalScrollIndicator={false}
            />
          </PulseRefresh>
        )}
      </View>
      <ScreenerSheet current={screener} onClose={() => setScreenerOpen(false)} visible={screenerOpen} />
    </Screen>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      {children}
    </View>
  )
}
