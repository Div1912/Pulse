import { useEffect } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'

import { colors, fonts } from '@/shared/tokens'

const AnimatedPath = Animated.createAnimatedComponent(Path)

/** Approximate length of the heartbeat path (see PulseMark geometry). */
const PATH_LENGTH = 120
const SIZE = 120

/** Total time the brand splash stays on screen before handing over. */
export const BRAND_SPLASH_MS = 2400

/**
 * In-app brand splash: the heartbeat line draws itself, the wordmark rises in, then the whole
 * thing fades out. Sits on top of the app, so the app underneath can finish booting meanwhile.
 */
export function BrandSplash({
  exiting,
  onExited,
  onShown,
}: {
  exiting: boolean
  onExited: () => void
  onShown?: () => void
}) {
  const { height, width } = useWindowDimensions()
  const draw = useSharedValue(0)
  const word = useSharedValue(0)
  const foot = useSharedValue(0)
  const fade = useSharedValue(1)

  useEffect(() => {
    draw.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) })
    word.value = withDelay(750, withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) }))
    foot.value = withDelay(1300, withTiming(1, { duration: 500 }))
  }, [draw, word, foot])

  useEffect(() => {
    if (!exiting) return
    fade.value = withTiming(0, { duration: 320 }, (finished) => {
      if (finished) runOnJS(onExited)()
    })
  }, [exiting, fade, onExited])

  const pathProps = useAnimatedProps(() => ({ strokeDashoffset: PATH_LENGTH * (1 - draw.value) }))
  const wordStyle = useAnimatedStyle(() => ({
    opacity: word.value,
    transform: [{ translateY: (1 - word.value) * 10 }],
  }))
  const footStyle = useAnimatedStyle(() => ({ opacity: foot.value }))
  const rootStyle = useAnimatedStyle(() => ({ opacity: fade.value }))

  return (
    <Animated.View onLayout={onShown} pointerEvents="auto" style={[styles.root, { height, width }, rootStyle]}>
      <View style={styles.center}>
        <Svg height={SIZE} viewBox="0 0 64 64" width={SIZE}>
          <AnimatedPath
            animatedProps={pathProps}
            d="M4 32 H20 L28 14 L38 50 L46 26 H60"
            fill="none"
            stroke={colors.accent}
            strokeDasharray={PATH_LENGTH}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={5.2}
          />
        </Svg>
        <Animated.View style={wordStyle}>
          <Text style={styles.word}>Pulse</Text>
          <Text style={styles.tagline}>See it first. Exit first.</Text>
        </Animated.View>
      </View>
      <Animated.View style={[styles.foot, footStyle]}>
        <Text style={styles.footText}>Data by CoinGecko</Text>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', gap: 12 },
  foot: { alignItems: 'center', bottom: 48, left: 0, position: 'absolute', right: 0 },
  footText: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13 },
  root: {
    left: 0,
    position: 'absolute',
    top: 0,
    alignItems: 'center',
    backgroundColor: colors.bg,
    justifyContent: 'center',
    zIndex: 100,
  },
  tagline: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 15, marginTop: 6, textAlign: 'center' },
  word: { color: colors.text, fontFamily: fonts.serif, fontSize: 44, letterSpacing: -0.5 },
})
