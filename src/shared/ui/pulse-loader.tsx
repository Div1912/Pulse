import { useEffect } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { colors } from '@/shared/tokens'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** Exact geometry of PulseMark (`M4 32 H20 L28 14 L38 50 L46 26 H60`). */
const PULSE_PATH = 'M4 32 H20 L28 14 L38 50 L46 26 H60'

/**
 * Total path length is ~112.4 units in the 64x64 viewBox. Using 116 gives a clean
 * dash/gap cycle so `strokeDashoffset = PATH_LENGTH * (3 - 2 * progress)` stays
 * strictly positive while sweeping continuously from left to right.
 */
const PATH_LENGTH = 116

function resolveSize(size: 'large' | 'small' | number) {
  if (size === 'small') return 22
  if (size === 'large') return 56
  return size
}

/**
 * Branded heartbeat loading indicator matching PulseMark.
 * Draws the trace left-to-right across a subtle ghost baseline, wipes out
 * left-to-right, and repeats smoothly on the UI thread.
 */
export function PulseLoader({
  color = colors.accent,
  size = 40,
  style,
}: {
  color?: string
  size?: 'large' | 'small' | number
  style?: StyleProp<ViewStyle>
}) {
  const px = resolveSize(size)
  const strokeWidth = px <= 24 ? 5.8 : 5.2
  const reducedMotion = useReducedMotion()
  const progress = useSharedValue(reducedMotion ? 0.5 : 0)

  useEffect(() => {
    if (reducedMotion) {
      progress.value = 0.5
      return
    }
    progress.value = 0
    progress.value = withRepeat(
      withSequence(
        withTiming(0.5, { duration: 540, easing: Easing.out(Easing.cubic) }),
        withTiming(1, { duration: 520, easing: Easing.in(Easing.cubic) }),
        withTiming(1, { duration: 140 }),
      ),
      -1,
      false,
    )
    return () => cancelAnimation(progress)
  }, [progress, reducedMotion])

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: PATH_LENGTH * (3 - 2 * progress.value),
  }))

  return (
    <View
      accessibilityLabel="Loading"
      accessibilityRole="progressbar"
      style={[{ alignItems: 'center', height: px, justifyContent: 'center', width: px }, style]}
    >
      <Svg height={px} viewBox="0 0 64 64" width={px}>
        <Path
          d={PULSE_PATH}
          fill="none"
          opacity={0.18}
          stroke={color}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={strokeWidth}
        />
        <AnimatedPath
          animatedProps={animatedProps}
          d={PULSE_PATH}
          fill="none"
          stroke={color}
          strokeDasharray={PATH_LENGTH}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={strokeWidth}
        />
      </Svg>
    </View>
  )
}
