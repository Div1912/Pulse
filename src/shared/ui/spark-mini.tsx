import { memo } from 'react'
import { View } from 'react-native'
import Svg, { Path } from 'react-native-svg'

import { colors } from '@/shared/tokens'

/**
 * Sharp directional zigzag trend arrow (`TrendingUp` / `TrendingDown` motif)
 * matching the Markets 1h mover indicators, colored from real price change.
 */
export const SparkMini = memo(function SparkMini({
  changePct,
  height = 22,
  width = 44,
}: {
  changePct: number | null
  seed?: number
  width?: number
  height?: number
}) {
  const isDown = changePct !== null && changePct < 0
  const isNeutral = changePct === null
  const color = isNeutral ? colors.textMuted : isDown ? colors.down : colors.up

  const linePath = isDown ? 'M 3 5.5 L 11.5 13.5 L 17 8 L 28.5 17.5' : 'M 3 16.5 L 11.5 8.5 L 17 14 L 28.5 4.5'
  const arrowPath = isDown ? 'M 22 17.5 L 28.5 17.5 L 28.5 11' : 'M 22 4.5 L 28.5 4.5 L 28.5 11'

  return (
    <View renderToHardwareTextureAndroid style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Svg height={22} viewBox="0 0 32 22" width={32}>
        <Path
          d={`${linePath} ${arrowPath}`}
          fill="none"
          stroke={color}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeOpacity={0.2}
          strokeWidth={4.4}
        />
        <Path d={linePath} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
        <Path d={arrowPath} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
      </Svg>
    </View>
  )
})
