import { memo } from 'react'
import { Text, View } from 'react-native'

import type { FeedCard, SafetyLabel as ApiLabel } from '@/shared/api/types'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { glass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'
import { SparkMini } from '@/shared/ui/spark-mini'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const LABELS: Record<ApiLabel, SafetyLabel> = { danger: 'Danger', risky: 'Risky', safe: 'Safe', unknown: 'Unknown' }

/** One Markets card: frosted glass surface · avatar · symbol + safety + context · sparkline · price & 1h pill. */
export const FeedRow = memo(function FeedRow({
  card,
  index = 0,
  onPress,
}: {
  card: FeedCard
  index?: number
  onPress?: (card: FeedCard) => void
}) {
  const change = card.change1hPct
  const isUp = change !== null && change > 0
  const isDown = change !== null && change < 0
  const changeColor = isUp ? colors.up : isDown ? colors.down : colors.textMuted
  const badgeBg = isUp ? colors.upTint : isDown ? colors.downTint : glass.fillQuiet

  return (
    <AppPressable
      accessibilityLabel={`${card.symbol}, ${formatUsdPrice(card.priceUsd)}, ${LABELS[card.label]}`}
      onPress={() => onPress?.(card)}
      style={{
        alignItems: 'center',
        backgroundColor: glass.fillCard,
        borderColor: glass.edgeSubtle,
        borderRadius: 20,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 10,
        marginBottom: 8,
        minHeight: 72,
        overflow: 'hidden',
        paddingHorizontal: 14,
        paddingVertical: 11,
      }}
    >
      <Sheen strength={0.13} />
      <TokenAvatar imageUrl={card.imageUrl} size={42} symbol={card.symbol} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, flexShrink: 1 }]}>
            {card.symbol}
          </Text>
          <SafetyPill compact label={LABELS[card.label]} />
          {card.seeker ? (
            <View
              style={{
                backgroundColor: 'rgba(200,241,105,0.14)',
                borderColor: 'rgba(200,241,105,0.36)',
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: 7,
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
      <SparkMini changePct={change} seed={index + card.symbol.charCodeAt(0)} width={52} />
      <View style={{ alignItems: 'flex-end', gap: 4, minWidth: 72 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{formatUsdPrice(card.priceUsd)}</Text>
        <View
          style={{
            backgroundColor: badgeBg,
            borderRadius: radius.pill,
            paddingHorizontal: 8,
            paddingVertical: 2,
          }}
        >
          <Text style={[text.micro, tabular, { color: changeColor, fontFamily: fonts.semibold }]}>
            {formatChange(change)}
          </Text>
        </View>
      </View>
    </AppPressable>
  )
})
