import { Text, View } from 'react-native'

import type { Position } from '@/shared/api/types'
import { formatChange, formatUsdPrice } from '@/shared/format'
import { colors, tabular, text } from '@/shared/tokens'
import { useMoney } from '@/shared/use-money'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** A token bought through Pulse: profit so far, what went in, and the average price paid. */
export function PositionRow({
  imageUrl = null,
  onPress,
  position,
}: {
  imageUrl?: string | null
  onPress: (position: Position) => void
  position: Position
}) {
  const money = useMoney()
  const up = position.pnlUsd >= 0
  const color = up ? colors.up : colors.down

  return (
    <AppPressable
      accessibilityLabel={`${position.symbol}, ${up ? 'up' : 'down'} ${money(Math.abs(position.pnlUsd))}`}
      onPress={() => onPress(position)}
      style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 72, paddingVertical: 12 }}
    >
      <TokenAvatar imageUrl={imageUrl} symbol={position.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {position.symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {position.open ? 'Open' : 'Closed'} · in {money(position.investedUsd)}
          {position.avgEntryUsd === null ? '' : ` · entry ${formatUsdPrice(String(position.avgEntryUsd))}`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color }]}>
          {up ? '+' : '−'}
          {money(Math.abs(position.pnlUsd))}
        </Text>
        {position.pnlPct === null ? null : (
          <Text style={[text.caption, tabular, { color }]}>{formatChange(position.pnlPct)}</Text>
        )}
      </View>
    </AppPressable>
  )
}
