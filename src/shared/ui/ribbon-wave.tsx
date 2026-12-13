import { useFocusEffect } from 'expo-router'
import { memo, useCallback, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { colors } from '@/shared/tokens'

const AnimatedPath = Animated.createAnimatedComponent(Path)

const THREADS = Array.from({ length: 14 }, (_, i) => i)
const DASH_LENGTH = 320

function RibbonThread({
  color,
  index,
  progress,
}: {
  color: string
  index: number
  progress: SharedValue<number>
}) {
  const offset = index * 3.4
  const opacity = Math.max(0.06, 0.86 - index * 0.058)
  const strokeWidth = Math.max(0.7, 2.0 - index * 0.09)
  const d = `M ${42 + offset * 0.9} 165 C ${58 + offset * 0.65} ${62 + offset * 0.4}, ${135 + offset * 0.25} ${12 + offset * 0.65}, 235 ${18 + offset * 1.15}`

  const animatedProps = useAnimatedProps(() => {
    const start = index * 0.022
    const local = Math.min(1, Math.max(0, (progress.value - start) / 0.7))
    return {
      strokeDashoffset: DASH_LENGTH * (1 - local),
    }
  })

  return (
    <AnimatedPath
      animatedProps={animatedProps}
      d={d}
      fill="none"
      stroke={color}
      strokeDasharray={DASH_LENGTH}
      strokeLinecap="round"
      strokeOpacity={opacity}
      strokeWidth={strokeWidth}
    />
  )
}

/**
 * Sweeping layered vector ribbon wave for hero balance cards.
 * Draws its 14 staggered threads in smoothly every time the screen gains focus, then breathes subtly.
 */
export const RibbonWave = memo(function RibbonWave({ color = colors.accent }: { color?: string }) {
  const reducedMotion = useReducedMotion()
  const [visit, setVisit] = useState(0)
  const progress = useSharedValue(reducedMotion ? 1 : 0)
  const drift = useSharedValue(0)

  useFocusEffect(
    useCallback(() => {
      setVisit((v) => v + 1)
    }, []),
  )

  useEffect(() => {
    if (visit === 0) return
    if (reducedMotion) {
      progress.value = 1
      drift.value = 0
      return
    }

    progress.value = 0
    drift.value = 0
    progress.value = withTiming(1, { duration: 920, easing: Easing.out(Easing.cubic) })
    drift.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 3800, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 3800, easing: Easing.inOut(Easing.sin) }),
      ),
      -1,
      false,
    )

    return () => {
      cancelAnimation(progress)
      cancelAnimation(drift)
    }
  }, [drift, progress, reducedMotion, visit])

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drift.value * -4 }, { scale: 1 + drift.value * 0.025 }],
  }))

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { alignItems: 'flex-end' }, containerStyle]}
    >
      <View style={{ height: '100%', width: '68%' }}>
        <Svg height="100%" preserveAspectRatio="xMaxYMid slice" viewBox="0 0 220 150" width="100%">
          {THREADS.map((i) => (
            <RibbonThread color={color} index={i} key={i} progress={progress} />
          ))}
        </Svg>
      </View>
    </Animated.View>
  )
})
