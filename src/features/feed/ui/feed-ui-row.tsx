import { Star } from 'lucide-react-native'
import { memo } from 'react'
import { Text, View } from 'react-native'

import type { FeedCard, SafetyLabel as ApiLabel } from '@/shared/api/types'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'
import { SparkMini } from '@/shared/ui/spark-mini'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const LABELS: Record<ApiLabel, SafetyLabel> = { danger: 'Danger', risky: 'Risky', safe: 'Safe', unknown: 'Unknown' }

/** Clean Markets token card: avatar · symbol + risk badge + context · sparkline · price & 1h %. */
export const FeedRow = memo(function FeedRow({
  card,
  index = 0,
  onPress,
  onToggleStar,
  starred,
}: {
  card: FeedCard
  index?: number
  onPress?: (card: FeedCard) => void
  onToggleStar?: (mint: string) => void
  starred?: boolean
}) {
  const change = card.change1hPct
  const isUp = change !== null && change > 0
  const isDown = change !== null && change < 0
  const changeColor = isUp ? colors.up : isDown ? colors.down : colors.textMuted

  return (
    <AppPressable
      accessibilityLabel={`${card.symbol}, ${formatUsdPrice(card.priceUsd)}, ${LABELS[card.label]}`}
      onPress={() => onPress?.(card)}
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 16,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 10,
        marginBottom: 8,
        minHeight: 68,
        paddingHorizontal: 13,
        paddingVertical: 11,
      }}
    >
      <TokenAvatar imageUrl={card.imageUrl} size={40} symbol={card.symbol} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, flexShrink: 1, fontSize: 14.5 }]}>
            {card.symbol}
          </Text>
          <SafetyPill compact label={LABELS[card.label]} />
          {card.seeker ? (
            <View
              style={{
                backgroundColor: 'rgba(200,241,105,0.12)',
                borderColor: 'rgba(200,241,105,0.28)',
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: 6,
                paddingVertical: 1,
              }}
            >
              <Text style={[text.micro, { color: colors.seeker }]}>Seeker</Text>
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {card.context}
        </Text>
      </View>
      <SparkMini changePct={change} seed={index + card.symbol.charCodeAt(0)} width={48} />
      <View style={{ alignItems: 'flex-end', gap: 2, minWidth: 68 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text, fontSize: 14.5 }]}>
          {formatUsdPrice(card.priceUsd)}
        </Text>
        <Text style={[text.micro, tabular, { color: changeColor, fontFamily: fonts.semibold }]}>
          {formatChange(change)}
        </Text>
      </View>
      {onToggleStar ? (
        <AppPressable
          accessibilityLabel={starred ? `Remove ${card.symbol} from watchlist` : `Star ${card.symbol}`}
          onPress={() => onToggleStar(card.mint)}
          style={{ padding: 4 }}
        >
          <Star
            color={starred ? colors.accent : colors.textFaint}
            fill={starred ? colors.accent : 'transparent'}
            size={15}
          />
        </AppPressable>
      ) : null}
    </AppPressable>
  )
})
