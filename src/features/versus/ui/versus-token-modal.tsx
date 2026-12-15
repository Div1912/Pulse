import { Check } from 'lucide-react-native'
import { ScrollView, Text, View } from 'react-native'

import type { VersusMarketInfo } from '@/shared/api/types'
import { colors, tabular, text } from '@/shared/tokens'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const fmtPrice = (v: number) =>
  v >= 1000
    ? `$${v.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
    : v >= 1
      ? `$${v.toFixed(2)}`
      : `$${v.toFixed(4)}`

export function VersusTokenModal({
  disabledSymbol,
  markets,
  onClose,
  onSelect,
  selectedSymbol,
  side,
  visible,
}: {
  disabledSymbol: string
  markets: VersusMarketInfo[]
  onClose: () => void
  onSelect: (symbol: string) => void
  selectedSymbol: string
  side: 'long' | 'short'
  visible: boolean
}) {
  const accent = side === 'long' ? colors.up : colors.down

  return (
    <GlassModal
      onClose={onClose}
      placement="bottom"
      showClose
      style={{ maxHeight: '76%' }}
      subtitle={side === 'long' ? 'Asset you expect to outperform' : 'Asset you expect to underperform'}
      title={side === 'long' ? 'Long asset' : 'Short asset'}
      visible={visible}
    >
      <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 6 }} showsVerticalScrollIndicator={false}>
        {markets.map((m) => {
          const isSelected = m.symbol === selectedSymbol
          const isOther = m.symbol === disabledSymbol
          const up = (m.change24hPct ?? 0) >= 0
          return (
            <AppPressable
              key={m.symbol}
              accessibilityLabel={`Pick ${m.symbol}`}
              disabled={isOther}
              onPress={() => {
                onSelect(m.symbol)
                onClose()
              }}
              style={{
                alignItems: 'center',
                backgroundColor: isSelected ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.025)',
                borderColor: isSelected ? 'rgba(255,255,255,0.18)' : 'rgba(255,255,255,0.06)',
                borderRadius: 16,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 12,
                opacity: isOther ? 0.34 : 1,
                paddingHorizontal: 14,
                paddingVertical: 12,
              }}
            >
              <TokenAvatar imageUrl={m.imageUrl} size={36} symbol={m.symbol} />
              <View style={{ flex: 1 }}>
                <Text style={[text.bodyStrong, { color: colors.text }]}>{m.symbol}</Text>
                <Text style={[text.caption, { color: colors.textMuted }]}>
                  {isOther ? `Selected as ${side === 'long' ? 'Short' : 'Long'}` : m.name}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{fmtPrice(m.markPrice)}</Text>
                {m.change24hPct !== null ? (
                  <Text style={[text.micro, tabular, { color: up ? colors.up : colors.down }]}>
                    {`${up ? '+' : ''}${m.change24hPct.toFixed(2)}%`}
                  </Text>
                ) : null}
              </View>
              {isSelected ? <Check color={accent} size={18} /> : null}
            </AppPressable>
          )
        })}
      </ScrollView>
    </GlassModal>
  )
}
