import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'

import { formatUsdPrice } from '@/shared/format'
import { colors, tabular, text } from '@/shared/tokens'
import { useScrub } from '@/shared/ui/use-scrub'

const PAD = 6

function when(sec: number) {
  const d = new Date(sec * 1000)
  const day = d.toLocaleDateString([], { day: 'numeric', month: 'short' })
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}

/**
 * Line chart with a soft gradient fill. `values` run oldest → newest; `times` (unix seconds) are optional.
 * Touch and drag to read the price and time at any point.
 */
export function LineChart({
  color,
  height = 180,
  times,
  values,
}: {
  color: string
  height?: number
  times?: number[]
  values: number[]
}) {
  const [width, setWidth] = useState(0)
  const { handlers, index } = useScrub(width, values.length)

  const { area, line, xs, ys } = useMemo(() => {
    if (width === 0 || values.length < 2) return { area: '', line: '', xs: [], ys: [] }
    const min = Math.min(...values)
    const max = Math.max(...values)
    const span = max - min || 1
    const x = (i: number) => (i / (values.length - 1)) * width
    const y = (v: number) => PAD + (1 - (v - min) / span) * (height - PAD * 2)
    const xs = values.map((_, i) => x(i))
    const ys = values.map((v) => y(v))
    const line = values.map((_, i) => `${i === 0 ? 'M' : 'L'}${xs[i]!.toFixed(1)} ${ys[i]!.toFixed(1)}`).join(' ')
    return { area: `${line} L${width} ${height} L0 ${height} Z`, line, xs, ys }
  }, [height, values, width])

  const hit = index !== null && index < values.length ? index : null
  const stamp = hit !== null ? times?.[hit] : undefined

  return (
    <View {...handlers} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {line ? (
        <Svg height={height} width={width}>
          <Defs>
            <LinearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={color} stopOpacity={0.22} />
              <Stop offset="1" stopColor={color} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={area} fill="url(#fill)" />
          <Path d={line} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} />
          {hit !== null ? (
            <>
              <Line stroke={colors.textFaint} strokeWidth={1} x1={xs[hit]} x2={xs[hit]} y1={0} y2={height} />
              <Circle cx={xs[hit]} cy={ys[hit]} fill={colors.bg} r={5} stroke={color} strokeWidth={2.5} />
            </>
          ) : null}
        </Svg>
      ) : null}
      {hit !== null ? (
        <View pointerEvents="none" style={{ left: 0, position: 'absolute', top: 0 }}>
          <Text style={[text.label, tabular, { color: colors.text }]}>{formatUsdPrice(String(values[hit]))}</Text>
          {stamp !== undefined ? <Text style={[text.micro, { color: colors.textMuted }]}>{when(stamp)}</Text> : null}
        </View>
      ) : null}
    </View>
  )
}
