import { memo } from 'react'
import { Text, View } from 'react-native'

import type { ExitAlert, Holding } from '@/shared/api/types'
import { formatChange, formatTokenAmount, formatUsdPrice } from '@/shared/format'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

/** "TP +50% · SL −20%", "Trailing stop 15%" or "No exit set". */
export function exitText(exit: ExitAlert | null): string {
  if (!exit) return 'No exit set'
  const parts = [
    exit.tpPct !== null ? `TP +${exit.tpPct}%` : null,
    exit.slPct !== null ? `SL −${exit.slPct}%` : null,
    exit.trailPct !== null ? `Trailing ${exit.trailPct}%` : null,
  ].filter((p): p is string => p !== null)
  if (parts.length === 0) return 'No exit set'
  return `${parts.join(' · ')}${exit.orderId ? ' · Jupiter' : ''}`
}

/** Clean holding row with avatar, symbol + 24h %, balance, value, PnL, and active exit tag (when configured). */
export const HoldingRow = memo(function HoldingRow({
  exit,
  holding,
  imageUrl = null,
  last = false,
  onPress,
  showExit = false,
  totalUsd = 0,
}: {
  exit?: ExitAlert | null
  holding: Holding
  imageUrl?: string | null
  last?: boolean
  onPress: (holding: Holding) => void
  showExit?: boolean
  totalUsd?: number
}) {
  const money = useMoney()
  const change = holding.change24hPct
  const isUp = change !== null && change > 0
  const isDown = change !== null && change < 0
  const changeColor = isUp ? colors.up : isDown ? colors.down : colors.textMuted
  const hasActiveExit = Boolean(exit && (exit.tpPct !== null || exit.slPct !== null || exit.trailPct !== null))

  return (
    <AppPressable
      accessibilityLabel={`${holding.symbol}, ${money(holding.valueUsd)}`}
      onPress={() => onPress(holding)}
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        paddingVertical: 13,
      }}
    >
      <TokenAvatar imageUrl={imageUrl} size={40} symbol={holding.symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 7 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, fontSize: 15 }]}>
            {holding.symbol}
          </Text>
          {change !== null ? (
            <Text style={[text.micro, tabular, { color: changeColor, fontFamily: fonts.semibold }]}>
              {formatChange(change)}
            </Text>
          ) : null}
        </View>
        <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
          {`${formatTokenAmount(holding.balance)} · ${formatUsdPrice(holding.priceUsd === null ? null : String(holding.priceUsd))}`}
        </Text>
        {showExit && hasActiveExit ? (
          <Text numberOfLines={1} style={[text.micro, { color: colors.up }]}>
            {exitText(exit ?? null)}
          </Text>
        ) : null}
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text style={[text.bodyStrong, tabular, { color: colors.text, fontSize: 15 }]}>{money(holding.valueUsd)}</Text>
        {holding.pnlUsd !== null ? (
          <Text
            numberOfLines={1}
            style={[text.micro, tabular, { color: holding.pnlUsd >= 0 ? colors.up : colors.down }]}
          >
            {holding.pnlUsd >= 0 ? '+' : '−'}
            {money(Math.abs(holding.pnlUsd))}
          </Text>
        ) : totalUsd > 0 ? (
          <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
            {`${Math.round((holding.valueUsd / totalUsd) * 100)}%`}
          </Text>
        ) : null}
      </View>
    </AppPressable>
  )
})
