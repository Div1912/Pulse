import { useQuery } from '@tanstack/react-query'
import { Text, View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { api } from '@/shared/api/client'
import type { PortfolioHistoryResponse } from '@/shared/api/types'
import { colors, tabular, text } from '@/shared/tokens'

/** H1: Clean daily portfolio net-worth sparkline over time. */
export function PortfolioHistoryChart({ address }: { address: string }) {
  const query = useQuery({
    enabled: Boolean(address),
    queryFn: () => api<PortfolioHistoryResponse>(`/portfolio/${encodeURIComponent(address)}/history`),
    queryKey: ['portfolio-history', address],
    staleTime: 60_000,
  })

  const points = query.data?.points ?? []
  if (points.length < 2) return null

  const values = points.map((p) => p.totalValueUsd)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, 0.01)
  const W = 280
  const H = 48
  const path = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * W
      const y = H - 4 - ((v - min) / span) * (H - 8)
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')

  const first = values[0] ?? 0
  const last = values[values.length - 1] ?? 0
  const deltaPct = first > 0 ? ((last - first) / first) * 100 : null
  const up = (deltaPct ?? 0) >= 0

  return (
    <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 10 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.micro, { color: colors.textMuted }]}>{`${points.length}-day net worth`}</Text>
        {deltaPct !== null ? (
          <Text style={[text.micro, tabular, { color: up ? colors.up : colors.down }]}>
            {`${up ? '+' : ''}${deltaPct.toFixed(1)}%`}
          </Text>
        ) : null}
      </View>
      <Svg height={H} viewBox={`0 0 ${W} ${H}`} width="100%">
        <Path d={path} fill="none" stroke={up ? colors.up : colors.down} strokeLinecap="round" strokeWidth={2} />
      </Svg>
    </View>
  )
}
