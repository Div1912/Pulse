import { FlashList } from '@shopify/flash-list'
import { useStore } from '@nanostores/react'
import { useQuery } from '@tanstack/react-query'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { ArrowUpRight, Link2, Search, Wallet, X } from 'lucide-react-native'
import { useCallback, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, Text, TextInput, View } from 'react-native'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { useTokenSearch } from '@/features/feed/data-access/use-token-search'
import { FeedRow } from '@/features/feed/ui/feed-ui-row'
import {
  addRecentSearch,
  clearRecentSearches,
  POPULAR_SOLANA_SEARCHES,
  readRecentSearches,
} from '@/features/feed/util/elastic-search'
import { $watched, $watchedPrefs, setWatchedAlertPref, unwatch, watch } from '@/features/lookup/watched-store'
import { PortfolioView } from '@/features/portfolio/portfolio-feature-view'
import { looksLikeSolanaLink, resolveSolanaLink } from '@/shared/api/resolve-link'
import type { FeedCard } from '@/shared/api/types'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

type SearchTab = 'tokens' | 'wallet'

/**
 * Global Solana elastic search (Tokens + Wallet lookup).
 * - Default mode (`tokens`): instant fuzzy search across Solana tokens, aliases, and mint addresses, plus recent/popular chips and live top tokens.
 * - `wallet` mode (or `?tab=wallet` / pasted Solana address): read-only wallet portfolio inspection with saved watched wallets.
 */
export function LookupFeatureWallet() {
  const router = useRouter()
  const params = useLocalSearchParams<{ tab?: string }>()
  const initialTab: SearchTab = params.tab === 'wallet' ? 'wallet' : 'tokens'
  const [tab, setTab] = useState<SearchTab>(initialTab)
  const [query, setQuery] = useState('')
  const [walletAddress, setWalletAddress] = useState<string | null>(null)
  const [walletError, setWalletError] = useState<string | null>(null)
  const [recentSearches, setRecentSearches] = useState<string[]>(() => readRecentSearches())
  const watched = useStore($watched)
  const watchedPrefs = useStore($watchedPrefs)

  const topFeed = useFeed('top')
  const trimmed = query.trim()
  const isExternalLink = tab === 'tokens' && looksLikeSolanaLink(trimmed)
  const linkResolve = useQuery({
    enabled: isExternalLink,
    queryFn: () => resolveSolanaLink(trimmed),
    queryKey: ['resolve-link', trimmed],
    retry: false,
    staleTime: 60_000,
  })
  const search = useTokenSearch(tab === 'tokens' && !isExternalLink ? query : '', topFeed.data?.cards)
  const looksLikeAddress = SOLANA_ADDRESS.test(trimmed)

  const openToken = useCallback(
    (card: FeedCard) => {
      if (trimmed.length > 0) setRecentSearches(addRecentSearch(card.symbol))
      router.push(ROUTES.token(card.mint))
    },
    [router, trimmed.length],
  )

  const inspectWallet = useCallback((addr: string) => {
    setTab('wallet')
    setQuery(addr)
    setWalletError(null)
    setWalletAddress(addr)
  }, [])

  const submitWallet = useCallback(() => {
    const value = query.trim()
    if (SOLANA_ADDRESS.test(value)) {
      setWalletError(null)
      setWalletAddress(value)
    } else {
      setWalletAddress(null)
      setWalletError(
        value.toLowerCase().endsWith('.skr')
          ? '.skr names cannot be looked up yet. Paste the Solana wallet address instead.'
          : 'Enter a valid Solana wallet address.',
      )
    }
  }, [query])

  const tokenCards = useMemo(() => {
    if (search.active) return search.cards
    return (topFeed.data?.cards ?? []).slice(0, 20)
  }, [search.active, search.cards, topFeed.data?.cards])

  const renderTokenRow = useCallback(
    ({ index, item }: { index: number; item: FeedCard }) => <FeedRow card={item} index={index} onPress={openToken} />,
    [openToken],
  )

  return (
    <Screen>
      {/* Top search header */}
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginLeft: -10, paddingBottom: 10 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))} />
        <GlassSurface
          blur={false}
          radius={16}
          style={{
            backgroundColor: colors.surface,
            borderColor: 'rgba(255,255,255,0.12)',
            flex: 1,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, height: 44, paddingHorizontal: 12 }}>
            <Search color={colors.textMuted} size={16} />
            <TextInput
              accessibilityLabel={tab === 'tokens' ? 'Search Solana tokens' : 'Solana wallet address'}
              autoCapitalize="none"
              autoCorrect={false}
              autoFocus
              onChangeText={(next) => {
                setQuery(next)
                if (walletError) setWalletError(null)
              }}
              onSubmitEditing={() => {
                if (tab === 'wallet') {
                  submitWallet()
                } else if (linkResolve.data?.mint) {
                  router.push(ROUTES.token(linkResolve.data.mint))
                } else if (search.cards.length > 0) {
                  openToken(search.cards[0]!)
                } else if (looksLikeAddress) {
                  inspectWallet(trimmed)
                }
              }}
              placeholder={
                tab === 'tokens' ? 'Search SOL, paste link, mint, or wallet' : 'Paste a Solana wallet address'
              }
              placeholderTextColor={colors.textFaint}
              returnKeyType="search"
              style={[text.body, { color: colors.text, flex: 1, paddingVertical: 0 }]}
              value={query}
            />
            {tab === 'tokens' && search.fetchingRemote ? (
              <ActivityIndicator color={colors.textMuted} size="small" />
            ) : null}
            {query.length > 0 ? (
              <AppPressable
                accessibilityLabel="Clear search"
                onPress={() => {
                  setQuery('')
                  setWalletError(null)
                  setWalletAddress(null)
                }}
                style={{ padding: 4 }}
              >
                <X color={colors.textMuted} size={16} />
              </AppPressable>
            ) : null}
          </View>
        </GlassSurface>
      </View>

      {/* Mode switcher: Tokens vs Wallet */}
      <View
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: 12,
          borderWidth: 1,
          flexDirection: 'row',
          marginBottom: 12,
          padding: 3,
        }}
      >
        {(
          [
            { id: 'tokens', label: 'Tokens' },
            { id: 'wallet', label: 'Wallet' },
          ] as const
        ).map((item) => {
          const active = tab === item.id
          return (
            <AppPressable
              accessibilityLabel={item.label}
              key={item.id}
              onPress={() => setTab(item.id)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? colors.accent : 'transparent',
                borderRadius: 9,
                justifyContent: 'center',
                paddingVertical: 8,
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text
                style={[
                  text.micro,
                  {
                    color: active ? colors.bg : colors.textMuted,
                    fontFamily: active ? fonts.semibold : fonts.medium,
                    fontSize: 13,
                  },
                ]}
              >
                {item.label}
              </Text>
            </AppPressable>
          )
        })}
      </View>

      {tab === 'tokens' ? (
        <View style={{ flex: 1 }}>
          {/* Smart DEX link resolver card (DexScreener / Birdeye / pump.fun / jup.ag / Solscan / Axiom) */}
          {isExternalLink ? (
            <View style={{ marginBottom: 10 }}>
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
                    paddingVertical: 12,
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
                    paddingVertical: 12,
                  }}
                >
                  <Link2 color={colors.accent} size={18} />
                  <View style={{ flex: 1 }}>
                    <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                      Open {linkResolve.data.symbol} ({linkResolve.data.name})
                    </Text>
                    <Text style={[text.micro, { color: colors.textMuted }]}>
                      Resolved from {linkResolve.data.source} · {shortAddress(linkResolve.data.mint)}
                    </Text>
                  </View>
                  <ArrowUpRight color={colors.accent} size={17} />
                </AppPressable>
              ) : linkResolve.isError ? (
                <View
                  style={{
                    backgroundColor: colors.dangerBg,
                    borderRadius: 14,
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                  }}
                >
                  <Text style={[text.caption, { color: colors.dangerFg }]}>
                    Could not find a Solana token in that link. Try a DexScreener, Birdeye, pump.fun, or jup.ag URL.
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Smart 1-tap wallet shortcut when user pastes a Solana address */}
          {looksLikeAddress ? (
            <AppPressable
              accessibilityLabel={`Inspect wallet ${shortAddress(trimmed)}`}
              onPress={() => inspectWallet(trimmed)}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface,
                borderColor: colors.accentTint,
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 10,
                marginBottom: 10,
                paddingHorizontal: 14,
                paddingVertical: 12,
              }}
            >
              <Wallet color={colors.accent} size={18} />
              <View style={{ flex: 1 }}>
                <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                  Inspect wallet {shortAddress(trimmed)}
                </Text>
                <Text style={[text.micro, { color: colors.textMuted }]}>Open watch-only portfolio</Text>
              </View>
              <ArrowUpRight color={colors.accent} size={17} />
            </AppPressable>
          ) : null}

          {!search.active ? (
            <View style={{ gap: 10, paddingBottom: 10 }}>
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
                        <Text style={[text.micro, { color: colors.text, fontFamily: fonts.semibold }]}>{item}</Text>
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
                      <Text style={[text.micro, { color: colors.text, fontFamily: fonts.semibold }]}>{sym}</Text>
                    </AppPressable>
                  ))}
                </ScrollView>
              </View>
            </View>
          ) : null}

          {search.waiting && tokenCards.length === 0 ? (
            <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
              <PulseLoader color={colors.accent} />
            </View>
          ) : !search.active && topFeed.isPending && tokenCards.length === 0 ? (
            <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
              <PulseLoader color={colors.accent} />
            </View>
          ) : tokenCards.length === 0 ? (
            <View style={{ alignItems: 'center', flex: 1, gap: 6, justifyContent: 'center', paddingHorizontal: 16 }}>
              <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
                No token found for “{trimmed}”
              </Text>
              <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
                Try a token symbol, full name, or paste a Solana mint address.
              </Text>
            </View>
          ) : (
            <FlashList
              contentContainerStyle={{ paddingBottom: 32 }}
              data={tokenCards}
              drawDistance={500}
              keyExtractor={(card) => card.mint}
              keyboardShouldPersistTaps="handled"
              ListHeaderComponent={
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    paddingBottom: 6,
                    paddingHorizontal: 2,
                  }}
                >
                  <Text style={[text.micro, { color: colors.textMuted }]}>
                    {search.active ? 'Search results' : 'Top on Solana'}
                  </Text>
                  <Text style={[text.micro, { color: colors.textFaint }]}>Price · 1h</Text>
                </View>
              }
              renderItem={renderTokenRow}
              showsVerticalScrollIndicator={false}
            />
          )}
        </View>
      ) : (
        <View style={{ flex: 1, gap: 10 }}>
          {walletError ? <Text style={[text.caption, { color: colors.dangerFg }]}>{walletError}</Text> : null}
          <PrimaryButton label="Inspect wallet" onPress={submitWallet} />

          {watched.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Text style={[text.micro, { color: colors.textMuted, paddingHorizontal: 2 }]}>Saved wallets</Text>
              <ScrollView
                contentContainerStyle={{ gap: 8 }}
                horizontal
                keyboardShouldPersistTaps="always"
                showsHorizontalScrollIndicator={false}
              >
                {watched.map((a) => (
                  <AppPressable
                    accessibilityLabel={`Open watched wallet ${shortAddress(a)}`}
                    key={a}
                    onPress={() => {
                      setWalletError(null)
                      setQuery(a)
                      setWalletAddress(a)
                    }}
                    style={{
                      backgroundColor: a === walletAddress ? colors.accentTint : colors.surface,
                      borderColor: a === walletAddress ? colors.accent : colors.hairline,
                      borderRadius: radius.button,
                      borderWidth: 1,
                      justifyContent: 'center',
                      minHeight: 38,
                      paddingHorizontal: 14,
                    }}
                  >
                    <Text style={[text.label, { color: a === walletAddress ? colors.accent : colors.text }]}>
                      {shortAddress(a)}
                    </Text>
                  </AppPressable>
                ))}
              </ScrollView>
            </View>
          ) : null}

          {walletAddress ? (
            <View style={{ flex: 1, paddingTop: 6 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Watch-only · no trading from here</Text>
                <TextButton
                  label={watched.includes(walletAddress) ? 'Stop watching' : 'Watch'}
                  onPress={() => (watched.includes(walletAddress) ? unwatch(walletAddress) : watch(walletAddress))}
                />
              </View>
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginBottom: 6, marginTop: 4 }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Trade alerts:</Text>
                {(
                  [
                    { enabled: false, label: 'Off', minUsd: 500 },
                    { enabled: true, label: '>$500', minUsd: 500 },
                    { enabled: true, label: '>$1k', minUsd: 1000 },
                    { enabled: true, label: '>$5k', minUsd: 5000 },
                  ] as const
                ).map((opt) => {
                  const pref = watchedPrefs[walletAddress]
                  const active = opt.enabled
                    ? Boolean(pref?.alertsEnabled && pref.minUsd === opt.minUsd)
                    : !pref?.alertsEnabled
                  return (
                    <AppPressable
                      accessibilityLabel={`Wallet alerts ${opt.label}`}
                      key={opt.label}
                      onPress={() =>
                        void setWatchedAlertPref(walletAddress, {
                          alertsEnabled: opt.enabled,
                          minUsd: opt.minUsd,
                          sides: 'both',
                        })
                      }
                      style={{
                        backgroundColor: active ? colors.accentTint : colors.surface,
                        borderColor: active ? colors.accent : colors.hairline,
                        borderRadius: 999,
                        borderWidth: 1,
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                      }}
                    >
                      <Text
                        style={[
                          text.micro,
                          {
                            color: active ? colors.accent : colors.textMuted,
                            fontFamily: active ? fonts.semibold : fonts.medium,
                          },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </AppPressable>
                  )
                })}
              </View>
              <PortfolioView address={walletAddress} readOnly />
            </View>
          ) : (
            <View style={{ alignItems: 'center', flex: 1, gap: 6, justifyContent: 'center', paddingHorizontal: 20 }}>
              <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
                Watch any Solana wallet
              </Text>
              <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
                Paste a public Solana address above to inspect balances and profit without connecting keys.
              </Text>
            </View>
          )}
        </View>
      )}
    </Screen>
  )
}
