import { Check, X } from 'lucide-react-native'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'

import type { VersusMarketInfo } from '@/shared/api/types'
import { colors, radius, tabular, text } from '@/shared/tokens'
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
  return (
    <Modal animationType="fade" onRequestClose={onClose} transparent visible={visible}>
      <Pressable
        onPress={onClose}
        style={{
          backgroundColor: 'rgba(0,0,0,0.72)',
          flex: 1,
          justifyContent: 'flex-end',
        }}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{
            backgroundColor: colors.surface,
            borderColor: colors.hairline,
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            borderWidth: 1,
            maxHeight: '72%',
            paddingBottom: 28,
            paddingHorizontal: 20,
            paddingTop: 18,
          }}
        >
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginBottom: 14,
            }}
          >
            <View>
              <Text style={[text.headline, { color: colors.text }]}>
                {side === 'long' ? 'Select Long asset' : 'Select Short asset'}
              </Text>
              <Text style={[text.caption, { color: colors.textMuted }]}>
                {side === 'long' ? 'Asset you expect to outperform' : 'Asset you expect to lag'}
              </Text>
            </View>
            <AppPressable
              accessibilityLabel="Close token picker"
              onPress={onClose}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface2,
                borderRadius: radius.pill,
                height: 36,
                justifyContent: 'center',
                width: 36,
              }}
            >
              <X color={colors.text} size={18} />
            </AppPressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 8 }}>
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
                    backgroundColor: isSelected ? colors.surface3 : colors.surface2,
                    borderColor: isSelected
                      ? side === 'long'
                        ? 'rgba(92,232,135,0.45)'
                        : 'rgba(248,98,116,0.45)'
                      : colors.hairline,
                    borderRadius: 16,
                    borderWidth: 1,
                    flexDirection: 'row',
                    gap: 12,
                    opacity: isOther ? 0.35 : 1,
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
                  {isSelected ? <Check color={side === 'long' ? colors.up : colors.down} size={18} /> : null}
                </AppPressable>
              )
            })}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  )
}
