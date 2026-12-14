import { memo } from 'react'
import { View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { colors } from '@/shared/tokens'

/**
 * Compact directional trend sparkline colored from real price change (`up`, `down`, or neutral).
 */
export const SparkMini = memo(function SparkMini({
  changePct,
  seed = 0,
  width = 58,
  height = 22,
}: {
  changePct: number | null
  seed?: number
  width?: number
  height?: number
}) {
  const isDown = changePct !== null && changePct < 0
  const color = isDown ? colors.down : colors.up
  const mag = Math.min(1, Math.abs(changePct ?? 0) / 8)
  const wobble = ((seed % 5) - 2) * 1.1

  const d = isDown
    ? `M 2 ${5 + mag * 1} C 12 ${7 - wobble}, 18 ${12 + wobble}, 27 ${10 - mag * 2} C 36 ${14 + wobble}, 45 ${16 + mag * 2}, ${width - 2} ${18}`
    : `M 2 ${17 - mag * 1} C 12 ${15 + wobble}, 18 ${11 - wobble}, 27 ${13 + mag * 1.5} C 36 ${8 - wobble}, 45 ${6 - mag * 1.5}, ${width - 2} ${4}`

  return (
    <View renderToHardwareTextureAndroid style={{ height, width }}>
      <Svg height={height} width={width}>
        <Path
          d={d}
          fill="none"
          stroke={color}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={0.22}
          strokeWidth={3.8}
        />
        <Path d={d} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.6} />
      </Svg>
    </View>
  )
})
