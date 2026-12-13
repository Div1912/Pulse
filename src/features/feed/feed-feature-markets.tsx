import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Compass, Search, X } from 'lucide-react-native'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { useTokenSearch } from '@/features/feed/data-access/use-token-search'
import { FeedRow } from '@/features/feed/ui/feed-ui-row'
import { FEED_TABS, FeedTabs } from '@/features/feed/ui/feed-ui-tabs'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { ApiError } from '@/shared/api/client'
import type { FeedCard, FeedTab } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { TextButton } from '@/shared/ui/button'
import { GlassView } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

/** Markets tab: Trending / New / Smart money token lists. A row opens the token screen. */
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

  const cards = searching ? search.cards : (feed.data?.cards ?? [])
  const updated = feed.data ? new Date(feed.data.updatedAt) : null

  return (
    <Screen tabbed>
      <AppHeader connected={signedIn} />
      <PracticeBanner />
      <GlassView radius={16} style={{ marginBottom: 4 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, height: 46, paddingHorizontal: 14 }}>
          <Search color={colors.textMuted} size={18} />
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
      </GlassView>
      {searching ? null : (
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <FeedTabs onChange={setTab} value={tab} />
          </View>
          <AppPressable
            accessibilityLabel="Explore all markets"
            onPress={() => router.push(ROUTES.explore)}
            style={{ alignItems: 'center', height: 40, justifyContent: 'center', width: 40 }}
          >
            <Compass color={colors.text} size={22} />
          </AppPressable>
        </View>
      )}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 4, paddingTop: 14 }}>
        <Text style={[text.caption, { color: colors.textFaint }]}>Token</Text>
        <Text style={[text.caption, { color: colors.textFaint }]}>Price / 1h</Text>
      </View>

      <View style={{ flex: 1 }}>
        {(searching ? search.waiting && cards.length === 0 : feed.isPending) ? (
          <Centered>
            <ActivityIndicator color={colors.accent} />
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
          <FlashList
            contentContainerStyle={{ paddingBottom: 8 }}
            data={cards}
            keyExtractor={(card) => card.mint}
            ListHeaderComponent={
              !searching && tab === 'smart' ? (
                <TextButton
                  label="See the wallets, ranked by profit"
                  onPress={() => router.push(ROUTES.smartMoney)}
                  style={{ alignItems: 'flex-start' }}
                />
              ) : null
            }
            ListFooterComponent={
              <Text style={[text.micro, { color: colors.textFaint, paddingTop: 16, textAlign: 'center' }]}>
                Data by CoinGecko
                {updated ? ` · updated ${updated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
              </Text>
            }
            keyboardShouldPersistTaps="handled"
            onRefresh={() => void feed.refetch()}
            refreshing={feed.isRefetching}
            renderItem={({ item }) => <FeedRow card={item} onPress={openToken} />}
            showsVerticalScrollIndicator={false}
          />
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
