import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { ActivityIndicator, Alert, Text, View } from 'react-native'

import { $session, clearSession, updatePrefs } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { FeedRow } from '@/features/feed/ui/feed-ui-row'
import { FeedTabs } from '@/features/feed/ui/feed-ui-tabs'
import { ApiError } from '@/shared/api/client'
import type { FeedCard, FeedTab } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

/** T1 Discover: Trending / New / Smart money. Rows open the token screen once it exists (next screen). */
export function FeedFeatureDiscover() {
  const router = useRouter()
  const session = useStore($session)
  const { disconnect } = useMobileWallet()
  const [tab, setTab] = useState<FeedTab>('trending')
  const feed = useFeed(tab)
  const signedIn = session !== null

  async function signOut() {
    await clearSession()
    updatePrefs({ guest: false })
    try {
      await disconnect()
    } catch {
      // wallet already disconnected
    }
    router.replace(ROUTES.welcome)
  }

  // Temporary until the account sheet (S14) exists.
  function onWalletPress() {
    if (!signedIn) return router.push(ROUTES.connect)
    Alert.alert('Wallet', 'Signed in with your wallet.', [
      { style: 'cancel', text: 'Close' },
      { onPress: () => void signOut(), style: 'destructive', text: 'Sign out' },
    ])
  }

  const openToken = useCallback((card: FeedCard) => router.push(ROUTES.token(card.mint)), [router])

  const cards = feed.data?.cards ?? []
  const updated = feed.data ? new Date(feed.data.updatedAt) : null

  return (
    <Screen tabbed>
      <AppHeader connected={signedIn} onWalletPress={onWalletPress} />
      <FeedTabs onChange={setTab} value={tab} />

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
              {tab === 'smart' ? 'Smart money is coming soon' : 'Nothing here right now'}
            </Text>
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {tab === 'smart'
                ? 'Tokens that wallets with a good track record are buying will show up here.'
                : 'Pull down to refresh.'}
            </Text>
          </Centered>
        ) : (
          <FlashList
            contentContainerStyle={{ paddingBottom: 8 }}
            data={cards}
            keyExtractor={(card) => card.mint}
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
