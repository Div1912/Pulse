import { Text, View } from 'react-native'

import type { ChartRange } from '@/shared/api/types'
import { colors, radius, text } from '@/shared/tokens'
import { LineChart } from '@/shared/ui/line-chart'
import { AppPressable } from '@/shared/ui/pressable'

export const RANGES: { id: ChartRange; label: string }[] = [
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '1d', label: '1D' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
]

export function TokenChart({
  closes,
  color,
  empty,
  onRange,
  range,
  times,
}: {
  closes: number[]
  color: string
  /** Shown instead of the line when there is nothing to draw (loading, or no trades in range). */
  empty: string | null
  onRange: (range: ChartRange) => void
  range: ChartRange
  /** Unix seconds for each close, so touching the chart can show the time. */
  times?: number[]
}) {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ height: 180, justifyContent: 'center' }}>
        {empty ? (
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>{empty}</Text>
        ) : (
          <LineChart color={color} times={times} values={closes} />
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {RANGES.map((item) => {
          const active = item.id === range
          return (
            <AppPressable
              accessibilityState={{ selected: active }}
              key={item.id}
              onPress={() => onRange(item.id)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? colors.surface2 : 'transparent',
                borderRadius: radius.pill,
                height: 36,
                justifyContent: 'center',
                minWidth: 56,
              }}
            >
              <Text style={[text.label, { color: active ? colors.text : colors.textMuted }]}>{item.label}</Text>
            </AppPressable>
          )
        })}
      </View>
    </View>
  )
}
