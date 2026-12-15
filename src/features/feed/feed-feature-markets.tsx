import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Compass, Flame, Search, TrendingDown, TrendingUp, X } from 'lucide-react-native'
import { memo, useCallback, useMemo, useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { useTokenSearch } from '@/features/feed/data-access/use-token-search'
import { FeedRow } from '@/features/feed/ui/feed-ui-row'
import { FEED_TABS, FeedTabs } from '@/features/feed/ui/feed-ui-tabs'
import { MarketsHeaderBg } from '@/features/feed/ui/markets-header-bg'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { ApiError } from '@/shared/api/client'
import type { FeedCard, FeedTab } from '@/shared/api/types'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { TextButton } from '@/shared/ui/button'
import { glass, GlassSurface, Sheen } from '@/shared/ui/glass'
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
  const tint = kind === 'gainer' ? colors.upTint : colors.downTint
  const Icon = kind === 'gainer' ? TrendingUp : TrendingDown

  return (
    <AppPressable
      accessibilityLabel={`${badgeLabel}: ${card.symbol}`}
      onPress={() => onPress(card)}
      style={{
        backgroundColor: glass.fillCard,
        borderColor: kind === 'gainer' ? 'rgba(92,232,135,0.24)' : 'rgba(248,98,116,0.24)',
        borderRadius: 20,
        borderWidth: 1,
        gap: 8,
        overflow: 'hidden',
        padding: 12,
      }}
      wrapperStyle={{ flex: 1 }}
    >
      <Sheen strength={0.16} />
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
          <Icon color={accent} size={13} />
          <Text style={[text.micro, { color: accent, fontFamily: fonts.semibold }]}>{badgeLabel}</Text>
        </View>
        <View style={{ backgroundColor: tint, borderRadius: radius.pill, paddingHorizontal: 7, paddingVertical: 1.5 }}>
          <Text style={[text.micro, tabular, { color: accent, fontFamily: fonts.bold }]}>
            {formatChange(card.change1hPct)}
          </Text>
        </View>
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        <TokenAvatar imageUrl={card.imageUrl} size={30} symbol={card.symbol} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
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

/** Markets tab: frosted search, segmented category pills, live 1h Gainer/Dip spotlight, and frosted token cards. */
export function FeedFeatureMarkets() {
  const router = useRouter()
  const session = useStore($session)
  const params = useLocalSearchParams<{ tab?: string }>()
  // Explore opens Markets on a chosen category: a new `tab` param switches the tab once, then the person can move on.
  const asked = FEED_TABS.find((t) => t.id === params.tab)?.id ?? null
  const [choice, setChoice] = useState<{ from: string | undefined; tab: FeedTab }>({
    from: params.tab,
    tab: asked ?? 'top',
  })
  if (params.tab !== choice.from) setChoice({ from: params.tab, tab: asked ?? choice.tab })
  const tab = choice.tab
  const setTab = (next: FeedTab) => setChoice((c) => ({ ...c, tab: next }))
  const [query, setQuery] = useState('')
  const feed = useFeed(tab)
  const search = useTokenSearch(query)
  const searching = search.active
  const signedIn = session !== null

  const openToken = useCallback((card: FeedCard) => router.push(ROUTES.token(card.mint)), [router])
  const renderCard = useCallback(
    ({ index, item }: { index: number; item: FeedCard }) => <FeedRow card={item} index={index} onPress={openToken} />,
    [openToken],
  )

  const cards = useMemo(
    () => (searching ? search.cards : (feed.data?.cards ?? [])),
    [feed.data?.cards, search.cards, searching],
  )
  const updated = feed.data ? new Date(feed.data.updatedAt) : null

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
      <MarketsHeaderBg heightOffset={searching ? 196 : 254} />
      <AppHeader connected={signedIn} />
      <PracticeBanner />
      <View style={{ gap: 10, paddingBottom: 10 }}>
        {searching ? null : (
          <View style={{ gap: 2, paddingHorizontal: 2, paddingTop: 2 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
              <View style={{ backgroundColor: colors.accent, borderRadius: 3, height: 6, width: 6 }} />
              <Text
                style={{
                  color: colors.accent,
                  fontFamily: fonts.bold,
                  fontSize: 10,
                  letterSpacing: 1.4,
                  textTransform: 'uppercase',
                }}
              >
                SOLANA MARKETS · LIVE
              </Text>
            </View>
            <Text style={[text.title, { color: colors.text, fontSize: 22, lineHeight: 28 }]}>Read the board early</Text>
          </View>
        )}
        <GlassSurface
          radius={18}
          style={{
            backgroundColor: 'rgba(13,15,19,0.78)',
            borderColor: 'rgba(255,255,255,0.14)',
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, height: 46, paddingHorizontal: 14 }}>
            <Search color={colors.accent} size={18} />
            <TextInput
              accessibilityLabel="Search tokens"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setQuery}
              placeholder="Search any token or paste an address"
              placeholderTextColor={colors.textFaint}
              returnKeyType="search"
              style={[text.body, { color: colors.text, flex: 1, paddingVertical: 0 }]}
              value={query}
            />
            {query.length > 0 ? (
              <AppPressable accessibilityLabel="Clear search" onPress={() => setQuery('')} style={{ padding: 4 }}>
                <X color={colors.textMuted} size={16} />
              </AppPressable>
            ) : null}
          </View>
        </GlassSurface>
        {searching ? null : (
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <FeedTabs onChange={setTab} value={tab} />
            </View>
            <GlassIconButton
              accessibilityLabel="Explore all markets"
              icon={<Compass color={colors.text} size={20} />}
              onPress={() => router.push(ROUTES.explore)}
              size={42}
              style={{
                backgroundColor: 'rgba(13,15,19,0.78)',
                borderColor: 'rgba(255,255,255,0.14)',
              }}
            />
          </View>
        )}
      </View>

      <View style={{ flex: 1 }}>
        {(searching ? search.waiting && cards.length === 0 : feed.isPending) ? (
          <Centered>
            <PulseLoader color={colors.accent} />
          </Centered>
        ) : !searching && feed.isError && cards.length === 0 ? (
          <Centered>
            <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
              {"Couldn't load the feed"}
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
                : tab === 'smart'
                  ? 'Smart wallets hold nothing we track right now'
                  : 'Nothing here right now'}
            </Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {searching ? 'Try the symbol, the full name or the token address.' : 'Pull down to refresh.'}
            </Text>
          </Centered>
        ) : (
          <PulseRefresh onRefresh={() => void feed.refetch()} refreshing={feed.isRefetching}>
            <FlashList
              contentContainerStyle={{ paddingBottom: 112, paddingTop: 4 }}
              data={cards}
              drawDistance={500}
              keyExtractor={(card) => card.mint}
              ListHeaderComponent={
                <View style={{ gap: 10, paddingBottom: 8 }}>
                  {!searching && tab === 'smart' ? (
                    <TextButton
                      label="See the wallets, ranked by profit"
                      onPress={() => router.push(ROUTES.smartMoney)}
                      style={{ alignSelf: 'flex-start' }}
                    />
                  ) : null}
                  {movers ? (
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <MoverCard badgeLabel="1H LEADER" card={movers.gainer} kind="gainer" onPress={openToken} />
                      <MoverCard
                        badgeLabel={(movers.loser.change1hPct ?? 0) < 0 ? '1H DIP' : 'RUNNER-UP'}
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
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                      <Flame color={colors.violet} size={13} />
                      <Text style={[text.micro, { color: colors.textMuted, letterSpacing: 0.6 }]}>
                        {searching ? 'SEARCH RESULTS' : 'LIVE TOKENS'}
                      </Text>
                    </View>
                    <Text style={[text.micro, { color: colors.textFaint, letterSpacing: 0.6 }]}>PRICE · 1H MOVE</Text>
                  </View>
                </View>
              }
              ListFooterComponent={
                <Text style={[text.micro, { color: colors.textFaint, paddingTop: 12, textAlign: 'center' }]}>
                  Data by CoinGecko
                  {updated
                    ? ` · updated ${updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
                    : ''}
                </Text>
              }
              keyboardShouldPersistTaps="handled"
              renderItem={renderCard}
              renderScrollComponent={renderPulseRefreshScroll}
              showsVerticalScrollIndicator={false}
            />
          </PulseRefresh>
        )}
      </View>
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
