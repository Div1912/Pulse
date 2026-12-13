import { memo } from 'react'
import { Text, View } from 'react-native'

import type { Holding } from '@/shared/api/types'
import { formatChange, formatTokenAmount, formatUsdPrice } from '@/shared/format'
import { colors, tabular, text } from '@/shared/tokens'
import { useMoney } from '@/shared/use-money'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** Wallet-home style row: icon · symbol · price + change · value · amount. */
export const HoldingRow = memo(function HoldingRow({
  holding,
  onPress,
}: {
  holding: Holding
  onPress: (holding: Holding) => void
}) {
  const money = useMoney()
  const change = holding.change24hPct
  const changeColor = change === null || change === 0 ? colors.textMuted : change > 0 ? colors.up : colors.down

  return (
    <AppPressable
      accessibilityLabel={`${holding.symbol}, ${money(holding.valueUsd)}`}
      onPress={() => onPress(holding)}
      style={{ alignItems: 'center', flexDirection: 'row', gap: 14, minHeight: 72, paddingVertical: 12 }}
    >
      <TokenAvatar imageUrl={null} symbol={holding.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {holding.symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {formatUsdPrice(holding.priceUsd === null ? null : String(holding.priceUsd))}
          {change === null ? '' : ` · `}
          {change === null ? null : <Text style={{ color: changeColor }}>{formatChange(change)}</Text>}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{money(holding.valueUsd)}</Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {formatTokenAmount(holding.balance)} {holding.symbol}
        </Text>
      </View>
    </AppPressable>
  )
})
