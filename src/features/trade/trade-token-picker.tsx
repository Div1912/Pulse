import { X } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { FlatList, Modal, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { useTokenSearch } from '@/features/feed/data-access/use-token-search'
import { BASE58, USDC_MINT, WRAPPED_SOL, type TradeToken } from '@/features/trade/trade-token'
import { formatTokenAmount, shortAddress } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { glass, GlassSurface, Sheen } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/**
 * Pick a token. Buy: trending and new tokens from the feed, or paste a token address. Sell: only the tokens you hold
 * (`owned` is given).
 */
export function TradeTokenPicker({
  onClose,
  onPick,
  owned,
  visible,
}: {
  onClose: () => void
  onPick: (token: TradeToken) => void
  /** When set, only these tokens are listed (the Sell side). */
  owned?: TradeToken[]
  visible: boolean
}) {
  const insets = useSafeAreaInsets()
  const [query, setQuery] = useState('')
  const top = useFeed('top')
  const trending = useFeed('trending')
  const found = useTokenSearch(owned ? '' : query)
  const fresh = useFeed('new')

  const rows = useMemo<TradeToken[]>(() => {
    const q = query.trim().toLowerCase()
    let list: TradeToken[]
    if (owned) list = owned
    else {
      const seen = new Set<string>()
      list = []
      for (const card of [
        ...found.cards,
        ...(top.data?.cards ?? []),
        ...(trending.data?.cards ?? []),
        ...(fresh.data?.cards ?? []),
      ]) {
        if (seen.has(card.mint) || card.mint === USDC_MINT || card.mint === WRAPPED_SOL) continue
        seen.add(card.mint)
        list.push({ balance: null, imageUrl: card.imageUrl, mint: card.mint, name: card.name, symbol: card.symbol })
      }
    }
    return q
      ? list.filter(
          (t) => t.symbol.toLowerCase().includes(q) || t.name.toLowerCase().includes(q) || t.mint === query.trim(),
        )
      : list
  }, [found.cards, fresh.data, owned, query, top.data, trending.data])

  const pasted = !owned && BASE58.test(query.trim()) && !rows.some((r) => r.mint === query.trim()) ? query.trim() : null

  function pick(token: TradeToken) {
    setQuery('')
    onPick(token)
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <View style={{ backgroundColor: 'rgba(0,0,0,0.62)', flex: 1, justifyContent: 'flex-end' }}>
        <View
          style={[
            {
              backgroundColor: glass.fillModal,
              borderColor: glass.edge,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderWidth: 1,
              height: '78%',
              overflow: 'hidden',
              paddingBottom: insets.bottom + 8,
              paddingHorizontal: 20,
              paddingTop: 16,
            },
            glass.shadow,
          ]}
        >
          <Sheen strength={0.2} />
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>
              {owned ? 'Sell which token?' : 'Choose a token'}
            </Text>
            <GlassIconButton
              accessibilityLabel="Close"
              icon={<X color={colors.text} size={20} />}
              onPress={onClose}
            />
          </View>
          <GlassSurface blur={false} radius={radius.button} style={{ marginVertical: 12 }}>
            <TextInput
              accessibilityLabel="Search tokens"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setQuery}
              placeholder={owned ? 'Search your tokens' : 'Search, or paste a token address'}
              placeholderTextColor={colors.textFaint}
              style={[
                text.body,
                {
                  color: colors.text,
                  height: 48,
                  paddingHorizontal: 16,
                },
              ]}
              value={query}
            />
          </GlassSurface>
          <FlatList
            data={rows}
            keyboardShouldPersistTaps="handled"
            keyExtractor={(t) => t.mint}
            ListEmptyComponent={
              pasted ? undefined : (
                <Text style={[text.body, { color: colors.textMuted, paddingTop: 24, textAlign: 'center' }]}>
                  {owned ? 'No tokens to sell here.' : trending.isPending ? 'Loading…' : 'No match.'}
                </Text>
              )
            }
            ListHeaderComponent={
              pasted ? (
                <AppPressable
                  accessibilityLabel="Use this token address"
                  onPress={() =>
                    pick({ balance: null, imageUrl: null, mint: pasted, name: pasted, symbol: shortAddress(pasted) })
                  }
                  style={{ backgroundColor: colors.surface, borderRadius: radius.card, marginBottom: 8, padding: 16 }}
                >
                  <Text style={[text.bodyStrong, { color: colors.text }]}>Use this address</Text>
                  <Text style={[text.caption, { color: colors.textMuted }]}>{shortAddress(pasted, 6, 6)}</Text>
                </AppPressable>
              ) : undefined
            }
            renderItem={({ item }) => (
              <AppPressable
                accessibilityLabel={item.symbol}
                onPress={() => pick(item)}
                style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 64, paddingVertical: 8 }}
              >
                <TokenAvatar imageUrl={item.imageUrl} size={44} symbol={item.symbol} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
                    {item.symbol}
                  </Text>
                  <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
                    {item.name}
                  </Text>
                </View>
                {item.balance !== null ? (
                  <Text style={[text.body, tabular, { color: colors.textMuted }]}>
                    {formatTokenAmount(String(item.balance))}
                  </Text>
                ) : null}
              </AppPressable>
            )}
            showsVerticalScrollIndicator={false}
          />
        </View>
      </View>
    </Modal>
  )
}
