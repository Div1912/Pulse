import { memo } from 'react'
import { Text, View } from 'react-native'

import type { FeedCard, SafetyLabel as ApiLabel } from '@/shared/api/types'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const LABELS: Record<ApiLabel, SafetyLabel> = { danger: 'Danger', risky: 'Risky', safe: 'Safe', unknown: 'Unknown' }

/** One feed row: no card, hairline separator (reference panel 1). */
export const FeedRow = memo(function FeedRow({
  card,
  onPress,
}: {
  card: FeedCard
  onPress?: (card: FeedCard) => void
}) {
  const change = card.change1hPct
  const changeColor = change === null || change === 0 ? colors.textMuted : change > 0 ? colors.up : colors.down

  return (
    <AppPressable
      accessibilityLabel={`${card.symbol}, ${formatUsdPrice(card.priceUsd)}, ${LABELS[card.label]}`}
      onPress={() => onPress?.(card)}
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 14,
        minHeight: 84,
        paddingVertical: 14,
      }}
    >
      <TokenAvatar imageUrl={card.imageUrl} symbol={card.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, flexShrink: 1 }]}>
            {card.symbol}
          </Text>
          {card.seeker ? (
            <View
              style={{ borderColor: colors.seeker, borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 8 }}
            >
              <Text style={[text.micro, { color: colors.seeker }]}>Seeker</Text>
            </View>
          ) : null}
        </View>
        <Text style={[text.body, tabular, { color: colors.textMuted }]}>{formatUsdPrice(card.priceUsd)}</Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textFaint }]}>
          {card.context}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 6 }}>
        <Text style={[text.bodyStrong, tabular, { color: changeColor }]}>{formatChange(change)}</Text>
        <SafetyPill label={LABELS[card.label]} />
      </View>
    </AppPressable>
  )
})
