import { Text, View } from 'react-native'

import type { Holding } from '@/shared/api/types'
import { ALLOCATION_COLORS, colors, radius, tabular, text } from '@/shared/tokens'

/**
 * Real-data multi-asset allocation bar + legend pills.
 * Only renders when `holdings` have positive USD value.
 */
export function AllocationBar({ holdings, totalUsd }: { holdings: readonly Holding[]; totalUsd: number }) {
  const positive = holdings.filter((h) => h.valueUsd > 0)
  if (positive.length === 0 || totalUsd <= 0) return null

  const sorted = [...positive].sort((a, b) => b.valueUsd - a.valueUsd)
  const top = sorted.slice(0, 3)
  const restUsd = sorted.slice(3).reduce((acc, h) => acc + h.valueUsd, 0)

  const segments = [
    ...top.map((h, idx) => ({
      color: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length],
      label: h.symbol,
      pct: Math.max(1, Math.round((h.valueUsd / totalUsd) * 100)),
      weight: Math.max(0.03, h.valueUsd / totalUsd),
    })),
    ...(restUsd > 0
      ? [
          {
            color: ALLOCATION_COLORS[3],
            label: 'Other',
            pct: Math.max(1, Math.round((restUsd / totalUsd) * 100)),
            weight: Math.max(0.03, restUsd / totalUsd),
          },
        ]
      : []),
  ]

  return (
    <View style={{ gap: 10, paddingTop: 6 }}>
      <View
        style={{
          backgroundColor: 'rgba(255,255,255,0.06)',
          borderRadius: radius.pill,
          flexDirection: 'row',
          gap: 3,
          height: 8,
          overflow: 'hidden',
        }}
      >
        {segments.map((seg) => (
          <View
            key={seg.label}
            style={{
              backgroundColor: seg.color,
              borderRadius: radius.pill,
              flex: seg.weight,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {segments.map((seg) => (
          <View key={seg.label} style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <View style={{ backgroundColor: seg.color, borderRadius: 4, height: 7, width: 7 }} />
            <Text style={[text.micro, { color: colors.text }]}>{seg.label}</Text>
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{seg.pct}%</Text>
          </View>
        ))}
      </View>
    </View>
  )
}
