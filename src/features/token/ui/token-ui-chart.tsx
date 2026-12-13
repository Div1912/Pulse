import { Text, View } from 'react-native'

import type { ChartRange } from '@/shared/api/types'
import { colors, radius, text } from '@/shared/tokens'
import { glass, GlassSurface } from '@/shared/ui/glass'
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
  empty: string | null
  onRange: (range: ChartRange) => void
  range: ChartRange
  /** Unix seconds for each close, so touching the chart can show the time. */
  times?: number[]
}) {
  return (
    <GlassSurface radius={24} style={{ gap: 14, padding: 14 }}>
      <View style={{ height: 184, justifyContent: 'center' }}>
        {empty ? (
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>{empty}</Text>
        ) : (
          <LineChart color={color} times={times} values={closes} />
        )}
      </View>
      <View
        style={{
          backgroundColor: 'rgba(255,255,255,0.04)',
          borderColor: glass.edgeSubtle,
          borderRadius: radius.pill,
          borderWidth: 1,
          flexDirection: 'row',
          padding: 3,
        }}
      >
        {RANGES.map((item) => {
          const active = item.id === range
          return (
            <AppPressable
              accessibilityState={{ selected: active }}
              key={item.id}
              onPress={() => onRange(item.id)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? colors.accent : 'transparent',
                borderRadius: radius.pill,
                height: 32,
                justifyContent: 'center',
                overflow: 'hidden',
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text style={[text.label, { color: active ? colors.accentInk : colors.textMuted }]}>{item.label}</Text>
            </AppPressable>
          )
        })}
      </View>
    </GlassSurface>
  )
}
