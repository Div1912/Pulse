import { useMemo, useState } from 'react'
import { View } from 'react-native'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'

/** Simple line chart with a soft gradient fill. `values` run oldest → newest. */
export function LineChart({ color, height = 180, values }: { color: string; height?: number; values: number[] }) {
  const [width, setWidth] = useState(0)

  const { area, line } = useMemo(() => {
    if (width === 0 || values.length < 2) return { area: '', line: '' }
    const min = Math.min(...values)
    const max = Math.max(...values)
    const span = max - min || 1
    const pad = 6
    const x = (i: number) => (i / (values.length - 1)) * width
    const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2)
    const points = values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
    const line = points.join(' ')
    return { area: `${line} L${width} ${height} L0 ${height} Z`, line }
  }, [height, values, width])

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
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
        </Svg>
      ) : null}
    </View>
  )
}
