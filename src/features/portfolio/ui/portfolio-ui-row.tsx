import { memo } from 'react'
import { Text, View } from 'react-native'

import type { ExitAlert, Holding } from '@/shared/api/types'
import { formatChange, formatTokenAmount, formatUsdPrice } from '@/shared/format'
import { colors, tabular, text } from '@/shared/tokens'
import { useMoney } from '@/shared/use-money'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** "TP +50% · SL −20%", "Trailing stop 15%" or "No exit set" (plan §05 screen 4). */
export function exitText(exit: ExitAlert | null): string {
  if (!exit) return 'No exit set'
  const parts = [
    exit.tpPct !== null ? `TP +${exit.tpPct}%` : null,
    exit.slPct !== null ? `SL −${exit.slPct}%` : null,
    exit.trailPct !== null ? `Trailing stop ${exit.trailPct}%` : null,
  ].filter((p): p is string => p !== null)
  if (parts.length === 0) return 'No exit set'
  // A real Jupiter order sells by itself; plain exits are Pulse alerts.
  return `${parts.join(' · ')}${exit.orderId ? ' · Jupiter order' : ''}`
}

/** Wallet-home style row: icon · symbol · price + change · value · amount, and its exits on your own wallet. */
export const HoldingRow = memo(function HoldingRow({
  exit,
  holding,
  imageUrl = null,
  onPress,
  showExit = false,
}: {
  /** The active exit for this token, or null. Only used when `showExit` is on. */
  exit?: ExitAlert | null
  holding: Holding
  imageUrl?: string | null
  onPress: (holding: Holding) => void
  showExit?: boolean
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
      <TokenAvatar imageUrl={imageUrl} symbol={holding.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {holding.symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {formatUsdPrice(holding.priceUsd === null ? null : String(holding.priceUsd))}
          {change === null ? '' : ` · `}
          {change === null ? null : <Text style={{ color: changeColor }}>{formatChange(change)}</Text>}
        </Text>
        {showExit ? (
          <Text numberOfLines={1} style={[text.caption, { color: exit ? colors.accent : colors.textFaint }]}>
            {exitText(exit ?? null)}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{money(holding.valueUsd)}</Text>
        {holding.pnlUsd !== null ? (
          <Text
            numberOfLines={1}
            style={[text.caption, tabular, { color: holding.pnlUsd >= 0 ? colors.up : colors.down }]}
          >
            {holding.pnlUsd >= 0 ? '+' : '−'}
            {money(Math.abs(holding.pnlUsd))} all-time
          </Text>
        ) : (
          <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
            {formatTokenAmount(holding.balance)} {holding.symbol}
          </Text>
        )}
      </View>
    </AppPressable>
  )
})
