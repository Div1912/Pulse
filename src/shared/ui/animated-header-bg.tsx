import { Image, type ImageContentPosition, type ImageProps } from 'expo-image'
import { useFocusEffect } from 'expo-router'
import { memo, useCallback, useEffect, useState } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'

import { colors, SCREEN_MARGIN } from '@/shared/tokens'

/**
 * Shared edge-to-edge animated header backdrop: renders a local artwork with subtle Ken Burns
 * motion, ambient accent pulse, diagonal specular sheen sweep, and multi-stop obsidian feathering
 * into `#08090B`. Pauses animations automatically when unfocused or under reduced motion.
 */
export const AnimatedHeaderBg = memo(function AnimatedHeaderBg({
  accentColor = colors.accent,
  aspectRatio,
  contentPosition = { left: '50%', top: '30%' },
  driftRange = 8,
  glowCenter = { cx: '66%', cy: '38%' },
  heightOffset = 250,
  idPrefix,
  scaleRange = [1.05, 1.13],
  source,
  topScrimOpacity = 0.72,
}: {
  accentColor?: string
  /** Optional natural width/height aspect ratio so the header container matches the image proportions cleanly. */
  aspectRatio?: number
  contentPosition?: ImageContentPosition
  driftRange?: number
  glowCenter?: { cx: string; cy: string }
  heightOffset?: number
  idPrefix: string
  scaleRange?: readonly [number, number]
  source: ImageProps['source']
  topScrimOpacity?: number
}) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const reducedMotion = Boolean(useReducedMotion())
  const [focused, setFocused] = useState(true)
  const drift = useSharedValue(0)
  const breathe = useSharedValue(0)
  const sheen = useSharedValue(0)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )

  useEffect(() => {
    if (reducedMotion || !focused) {
      cancelAnimation(drift)
      cancelAnimation(breathe)
      cancelAnimation(sheen)
      return
    }

    drift.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 7500, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 7500, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    )
    breathe.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 4800, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 4800, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    )
    sheen.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 3600, easing: Easing.inOut(Easing.cubic) }),
          withTiming(1, { duration: 2400 }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
        false,
      ),
    )

    return () => {
      cancelAnimation(drift)
      cancelAnimation(breathe)
      cancelAnimation(sheen)
    }
  }, [breathe, drift, focused, reducedMotion, sheen])

  const imageMotionStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      return { transform: [{ scale: scaleRange[0] }, { translateX: 0 }, { translateY: 0 }] }
    }
    return {
      transform: [
        { scale: interpolate(breathe.value, [0, 1], [scaleRange[0], scaleRange[1]]) },
        { translateX: interpolate(drift.value, [0, 1], [-driftRange, driftRange]) },
        { translateY: interpolate(breathe.value, [0, 1], [-2, 3]) },
      ],
    }
  })

  const auraStyle = useAnimatedStyle(() => ({
    opacity: reducedMotion ? 0.55 : interpolate(breathe.value, [0, 1], [0.38, 0.78]),
  }))

  const sweepStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: 0 }
    return {
      opacity: interpolate(sheen.value, [0, 0.25, 0.75, 1], [0, 0.22, 0.16, 0]),
      transform: [
        { translateX: interpolate(sheen.value, [0, 1], [-width * 0.85, width * 1.15]) },
        { rotate: '-20deg' },
      ],
    }
  })

  const auraId = `${idPrefix}-aura`
  const sweepId = `${idPrefix}-sweep`
  const vertId = `${idPrefix}-vert`
  const leftId = `${idPrefix}-left`

  const containerHeight = aspectRatio
    ? Math.max(insets.top + 170, Math.round(width / aspectRatio))
    : insets.top + heightOffset

  return (
    <View
      pointerEvents="none"
      style={{
        height: containerHeight,
        left: -SCREEN_MARGIN,
        overflow: 'hidden',
        position: 'absolute',
        right: -SCREEN_MARGIN,
        top: -(insets.top + 8),
      }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, imageMotionStyle]}>
        <Image
          accessibilityIgnoresInvertColors
          contentFit="cover"
          contentPosition={contentPosition}
          source={source}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, auraStyle]}>
        <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" width="100%">
          <Defs>
            <RadialGradient cx={glowCenter.cx} cy={glowCenter.cy} id={auraId} r="56%">
              <Stop offset="0%" stopColor={accentColor} stopOpacity="0.26" />
              <Stop offset="55%" stopColor={accentColor} stopOpacity="0.08" />
              <Stop offset="100%" stopColor={colors.bg} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect fill={`url(#${auraId})`} height="100" width="100" x="0" y="0" />
        </Svg>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          {
            bottom: -40,
            position: 'absolute',
            top: -40,
            width: 110,
          },
          sweepStyle,
        ]}
      >
        <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" width="100%">
          <Defs>
            <LinearGradient id={sweepId} x1="0" x2="1" y1="0" y2="0">
              <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <Stop offset="50%" stopColor="#A6FFD2" stopOpacity="0.46" />
              <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${sweepId})`} height="100" width="100" x="0" y="0" />
        </Svg>
      </Animated.View>

      <Svg pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={vertId} x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0%" stopColor={colors.bg} stopOpacity={String(topScrimOpacity)} />
            <Stop offset="24%" stopColor={colors.bg} stopOpacity="0.24" />
            <Stop offset="58%" stopColor={colors.bg} stopOpacity="0.34" />
            <Stop offset="85%" stopColor={colors.bg} stopOpacity="0.82" />
            <Stop offset="100%" stopColor={colors.bg} stopOpacity="1" />
          </LinearGradient>
          <LinearGradient id={leftId} x1="0" x2="1" y1="0" y2="0">
            <Stop offset="0%" stopColor={colors.bg} stopOpacity="0.64" />
            <Stop offset="48%" stopColor={colors.bg} stopOpacity="0.2" />
            <Stop offset="100%" stopColor={colors.bg} stopOpacity="0.14" />
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#${vertId})`} height="100" width="100" x="0" y="0" />
        <Rect fill={`url(#${leftId})`} height="100" width="100" x="0" y="0" />
      </Svg>
    </View>
  )
})
