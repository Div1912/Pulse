import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { FeedRow } from '@/features/feed/ui/feed-ui-row'
import { FeedTabs } from '@/features/feed/ui/feed-ui-tabs'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { ApiError } from '@/shared/api/client'
import type { FeedCard, FeedTab } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

/** Markets tab: Trending / New / Smart money token lists. A row opens the token screen. */
export function FeedFeatureMarkets() {
  const router = useRouter()
  const session = useStore($session)
  const [tab, setTab] = useState<FeedTab>('trending')
  const feed = useFeed(tab)
  const signedIn = session !== null

  const openToken = useCallback((card: FeedCard) => router.push(ROUTES.token(card.mint)), [router])

  const cards = feed.data?.cards ?? []
  const updated = feed.data ? new Date(feed.data.updatedAt) : null

  return (
    <Screen tabbed>
      <AppHeader connected={signedIn} />
      <PracticeBanner />
      <FeedTabs onChange={setTab} value={tab} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingBottom: 4, paddingTop: 14 }}>
        <Text style={[text.caption, { color: colors.textFaint }]}>Token</Text>
        <Text style={[text.caption, { color: colors.textFaint }]}>Price / 1h</Text>
      </View>

      <View style={{ flex: 1 }}>
        {feed.isPending ? (
          <Centered>
            <ActivityIndicator color={colors.accent} />
          </Centered>
        ) : feed.isError && cards.length === 0 ? (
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
              {tab === 'smart' ? 'Smart wallets hold nothing we track right now' : 'Nothing here right now'}
            </Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>Pull down to refresh.</Text>
          </Centered>
        ) : (
          <FlashList
            contentContainerStyle={{ paddingBottom: 8 }}
            data={cards}
            keyExtractor={(card) => card.mint}
            ListHeaderComponent={
              tab === 'smart' ? (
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
