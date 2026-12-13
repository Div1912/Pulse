import { memo } from 'react'
import { Text, View } from 'react-native'

import type { ExitAlert, Holding } from '@/shared/api/types'
import { formatChange, formatTokenAmount, formatUsdPrice } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { glass } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'
import { useMoney } from '@/shared/use-money'

/** "TP +50% · SL −20%", "Trailing stop 15%" or "No exit set" (plan §05 screen 4). */
export function exitText(exit: ExitAlert | null): string {
  if (!exit) return 'No exit set'
  const parts = [
    exit.tpPct !== null ? `TP +${exit.tpPct}%` : null,
    exit.slPct !== null ? `SL −${exit.slPct}%` : null,
    exit.trailPct !== null ? `Trailing stop ${exit.trailPct}%` : null,
  ].filter((p): p is string => p !== null)
  if (parts.length === 0) return 'No exit set'
  return `${parts.join(' · ')}${exit.orderId ? ' · Jupiter order' : ''}`
}

/** Asset holding row with portfolio share bar, price + 24h move badge, USD value, PnL and active exit tag. */
export const HoldingRow = memo(function HoldingRow({
  exit,
  holding,
  imageUrl = null,
  onPress,
  showExit = false,
  totalUsd = 0,
}: {
  exit?: ExitAlert | null
  holding: Holding
  imageUrl?: string | null
  onPress: (holding: Holding) => void
  showExit?: boolean
  totalUsd?: number
}) {
  const money = useMoney()
  const change = holding.change24hPct
  const isUp = change !== null && change > 0
  const isDown = change !== null && change < 0
  const changeColor = isUp ? colors.up : isDown ? colors.down : colors.textMuted
  const share = totalUsd > 0 ? Math.min(1, Math.max(0.04, holding.valueUsd / totalUsd)) : 0

  return (
    <AppPressable
      accessibilityLabel={`${holding.symbol}, ${money(holding.valueUsd)}`}
      onPress={() => onPress(holding)}
      style={{
        borderBottomColor: colors.hairline,
        borderBottomWidth: 1,
        gap: 8,
        paddingVertical: 12,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <TokenAvatar imageUrl={imageUrl} size={44} symbol={holding.symbol} />
        <View style={{ flex: 1, gap: 3 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
              {holding.symbol}
            </Text>
            {change !== null ? (
              <View
                style={{
                  backgroundColor: isUp ? colors.upTint : isDown ? colors.downTint : glass.fillQuiet,
                  borderRadius: radius.pill,
                  paddingHorizontal: 7,
                  paddingVertical: 1.5,
                }}
              >
                <Text style={[text.micro, tabular, { color: changeColor, fontFamily: fonts.semibold }]}>
                  {formatChange(change)}
                </Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={1} style={[text.caption, tabular, { color: colors.textMuted }]}>
            {formatTokenAmount(holding.balance)} {holding.symbol} ·{' '}
            {formatUsdPrice(holding.priceUsd === null ? null : String(holding.priceUsd))}
          </Text>
          {showExit ? (
            <Text numberOfLines={1} style={[text.micro, { color: exit ? colors.accent : colors.textFaint }]}>
              {exitText(exit ?? null)}
            </Text>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 3 }}>
          <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{money(holding.valueUsd)}</Text>
          {holding.pnlUsd !== null ? (
            <Text
              numberOfLines={1}
              style={[text.micro, tabular, { color: holding.pnlUsd >= 0 ? colors.up : colors.down }]}
            >
              {holding.pnlUsd >= 0 ? '+' : '−'}
              {money(Math.abs(holding.pnlUsd))} P&L
            </Text>
          ) : totalUsd > 0 ? (
            <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
              {Math.round((holding.valueUsd / totalUsd) * 100)}% share
            </Text>
          ) : null}
        </View>
      </View>
      {share > 0 ? (
        <View style={{ backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 4, height: 3, overflow: 'hidden' }}>
          <View
            style={{
              backgroundColor: colors.violet,
              borderRadius: 4,
              height: 3,
              width: `${Math.round(share * 100)}%`,
            }}
          />
        </View>
      ) : null}
    </AppPressable>
  )
})
