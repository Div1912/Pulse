import { memo } from 'react'
import { Text, View } from 'react-native'

import type { FeedCard, SafetyLabel as ApiLabel } from '@/shared/api/types'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const LABELS: Record<ApiLabel, SafetyLabel> = { danger: 'Danger', risky: 'Risky', safe: 'Safe', unknown: 'Unknown' }

/** One Markets row: logo · symbol + safety + context · price and 1 h move on the right. */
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
      style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 72, paddingVertical: 10 }}
    >
      <TokenAvatar imageUrl={card.imageUrl} size={46} symbol={card.symbol} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, flexShrink: 1 }]}>
            {card.symbol}
          </Text>
          <SafetyPill compact label={LABELS[card.label]} />
          {card.seeker ? (
            <View
              style={{ borderColor: colors.seeker, borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: 8 }}
            >
              <Text style={[text.micro, { color: colors.seeker }]}>Seeker</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textFaint }]}>
          {card.context}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 3 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{formatUsdPrice(card.priceUsd)}</Text>
        <Text style={[text.caption, tabular, { color: changeColor }]}>{formatChange(change)}</Text>
      </View>
    </AppPressable>
  )
})
