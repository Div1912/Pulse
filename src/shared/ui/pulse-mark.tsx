import Svg, { Path } from 'react-native-svg'

import { colors } from '@/shared/tokens'

/** The Pulse logo mark: one heartbeat line with an upward tick. Same geometry as the app icon. */
export function PulseMark({ color = colors.accent, size = 96 }: { color?: string; size?: number }) {
  return (
    <Svg height={size} viewBox="0 0 64 64" width={size}>
      <Path
        d="M4 32 H20 L28 14 L38 50 L46 26 H60"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={5.2}
      />
    </Svg>
  )
}
