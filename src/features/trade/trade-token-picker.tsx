import { Search, X } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { FlatList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native'

import { useFeed } from '@/features/feed/data-access/use-feed'
import { useTokenSearch } from '@/features/feed/data-access/use-token-search'
import { BASE58, USDC_MINT, WRAPPED_SOL, type TradeToken } from '@/features/trade/trade-token'
import { formatTokenAmount, shortAddress } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { glass } from '@/shared/ui/glass'
import { GlassModal } from '@/shared/ui/glass-modal'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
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
  const { height } = useWindowDimensions()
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
    <GlassModal
      animationType="slide"
      eyebrow={owned ? 'Your holdings' : 'Solana markets'}
      onClose={onClose}
      placement="bottom"
      showClose
      style={{ height: Math.round(height * 0.78) }}
      title={owned ? 'Sell which token?' : 'Choose a token'}
      visible={visible}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: '#15171C',
          borderColor: glass.edgeSubtle,
          borderRadius: radius.button,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 10,
          height: 48,
          paddingHorizontal: 14,
        }}
      >
        <Search color={colors.textMuted} size={17} strokeWidth={2} />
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
              flex: 1,
              height: 48,
            },
          ]}
          value={query}
        />
        {query.length > 0 ? (
          <AppPressable accessibilityLabel="Clear search" onPress={() => setQuery('')} style={{ padding: 4 }}>
            <X color={colors.textMuted} size={16} />
          </AppPressable>
        ) : null}
      </View>

      <GroupCard style={{ borderRadius: 22, flex: 1, padding: 0 }}>
        <FlatList
          data={rows}
          keyboardShouldPersistTaps="handled"
          keyExtractor={(t) => t.mint}
          ListEmptyComponent={
            pasted ? undefined : owned || !trending.isPending ? (
              <Text style={[text.body, { color: colors.textMuted, paddingVertical: 28, textAlign: 'center' }]}>
                {owned ? 'No tokens to sell here.' : 'No match.'}
              </Text>
            ) : (
              <View style={{ alignItems: 'center', paddingVertical: 28 }}>
                <PulseLoader color={colors.accent} />
              </View>
            )
          }
          ListHeaderComponent={
            pasted ? (
              <AppPressable
                accessibilityLabel="Use this token address"
                onPress={() =>
                  pick({ balance: null, imageUrl: null, mint: pasted, name: pasted, symbol: shortAddress(pasted) })
                }
                style={{
                  backgroundColor: colors.accentTint,
                  borderColor: 'rgba(97,238,129,0.28)',
                  borderRadius: 16,
                  borderWidth: 1,
                  margin: 10,
                  padding: 14,
                }}
              >
                <Text style={[text.bodyStrong, { color: colors.accent }]}>Use this address</Text>
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>{shortAddress(pasted, 6, 6)}</Text>
              </AppPressable>
            ) : undefined
          }
          renderItem={({ index, item }) => (
            <AppPressable
              accessibilityLabel={item.symbol}
              onPress={() => pick(item)}
              style={{
                alignItems: 'center',
                borderTopColor: index === 0 ? 'transparent' : 'rgba(255,255,255,0.06)',
                borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                flexDirection: 'row',
                gap: 12,
                minHeight: 62,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <TokenAvatar imageUrl={item.imageUrl} size={40} symbol={item.symbol} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
                  {item.symbol}
                </Text>
                <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
                  {item.name}
                </Text>
              </View>
              {item.balance !== null ? (
                <View
                  style={{
                    backgroundColor: '#181A20',
                    borderColor: glass.edgeSubtle,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                  }}
                >
                  <Text style={[text.caption, tabular, { color: colors.text }]}>
                    {formatTokenAmount(String(item.balance))}
                  </Text>
                </View>
              ) : null}
            </AppPressable>
          )}
          showsVerticalScrollIndicator={false}
        />
      </GroupCard>
    </GlassModal>
  )
}
