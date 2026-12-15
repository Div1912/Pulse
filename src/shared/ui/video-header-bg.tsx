import type * as ExpoVideo from 'expo-video'
import { useFocusEffect } from 'expo-router'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native'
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
import { AnimatedHeaderBg } from '@/shared/ui/animated-header-bg'

let video: typeof ExpoVideo | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  video = require('expo-video') as typeof ExpoVideo
} catch {
  video = null
}

/** Natural dimensions of header-bg.mp4: ~644x1260 portrait. */
const HEADER_VIDEO = require('../../../assets/videos/header-bg.mp4') as number
const VIDEO_ASPECT = 643.78 / 1260
const FALLBACK_IMG = require('../../../assets/images/portfolio-header.jpg') as number

function VideoHeaderLayer({
  accentColor,
  animate,
  aspectRatio,
  focalY,
  height,
  idPrefix,
  opacity,
  reducedMotion,
  source,
  topScrimOpacity,
  width,
}: {
  accentColor: string
  animate: boolean
  aspectRatio: number
  focalY: number
  height: number
  idPrefix: string
  opacity: number
  reducedMotion: boolean
  source: number
  topScrimOpacity: number
  width: number
}) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const [surfaceKey, setSurfaceKey] = useState(0)
  const wasBackgroundedRef = useRef(false)
  const focusedRef = useRef(true)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const drift = useSharedValue(0)
  const breathe = useSharedValue(0)
  const sheen = useSharedValue(0)

  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
    p.audioMixingMode = 'mixWithOthers'
    p.play()
  })

  const startMotion = useCallback(() => {
    if (!animate || reducedMotion) {
      cancelAnimation(drift)
      cancelAnimation(breathe)
      cancelAnimation(sheen)
      return
    }
    drift.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 7200, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 7200, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    )
    breathe.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 4600, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 4600, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    )
    sheen.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 3400, easing: Easing.inOut(Easing.cubic) }),
          withTiming(1, { duration: 2400 }),
          withTiming(0, { duration: 0 }),
        ),
        -1,
        false,
      ),
    )
  }, [animate, breathe, drift, reducedMotion, sheen])

  const stopMotion = useCallback(() => {
    cancelAnimation(drift)
    cancelAnimation(breathe)
    cancelAnimation(sheen)
  }, [breathe, drift, sheen])

  const syncPlayback = useCallback(
    (shouldPlay: boolean) => {
      try {
        if (shouldPlay) {
          if (!player.playing && player.status === 'readyToPlay') player.play()
        } else if (player.playing) {
          player.pause()
        }
      } catch {
        // Ignore if native player is releasing
      }
    },
    [player],
  )

  const scheduleSync = useCallback(
    (shouldPlay: boolean) => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
      syncTimerRef.current = setTimeout(() => syncPlayback(shouldPlay), 140)
    },
    [syncPlayback],
  )

  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true
      scheduleSync(true)
      startMotion()
      return () => {
        focusedRef.current = false
        scheduleSync(false)
        stopMotion()
      }
    }, [scheduleSync, startMotion, stopMotion]),
  )

  useEffect(() => {
    const playSub = player.addListener('playingChange', (payload) => {
      if (focusedRef.current && !payload.isPlaying && AppState.currentState === 'active') syncPlayback(true)
    })
    const statusSub = player.addListener('statusChange', (payload) => {
      if (focusedRef.current && payload.status === 'readyToPlay' && AppState.currentState === 'active') {
        syncPlayback(true)
      }
    })
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'background' || state === 'inactive') {
        wasBackgroundedRef.current = true
      } else if (state === 'active') {
        if (wasBackgroundedRef.current) {
          wasBackgroundedRef.current = false
          setSurfaceKey((k) => k + 1)
        }
        syncPlayback(focusedRef.current)
      }
    })

    return () => {
      if (syncTimerRef.current) clearTimeout(syncTimerRef.current)
      playSub.remove()
      statusSub.remove()
      appSub.remove()
    }
  }, [player, syncPlayback])

  const videoMotionStyle = useAnimatedStyle(() => {
    if (!animate || reducedMotion) {
      return { transform: [{ scale: 1 }, { translateX: 0 }, { translateY: 0 }] }
    }
    return {
      transform: [
        { scale: interpolate(breathe.value, [0, 1], [1.03, 1.09]) },
        { translateX: interpolate(drift.value, [0, 1], [-7, 7]) },
        { translateY: interpolate(breathe.value, [0, 1], [-2, 3]) },
      ],
    }
  })

  const auraMotionStyle = useAnimatedStyle(() => ({
    opacity: !animate || reducedMotion ? 1 : interpolate(breathe.value, [0, 1], [0.55, 1]),
  }))

  const sweepStyle = useAnimatedStyle(() => {
    if (!animate || reducedMotion) return { opacity: 0 }
    return {
      opacity: interpolate(sheen.value, [0, 0.25, 0.75, 1], [0, 0.2, 0.14, 0]),
      transform: [
        { translateX: interpolate(sheen.value, [0, 1], [-width * 0.85, width * 1.15]) },
        { rotate: '-20deg' },
      ],
    }
  })

  // Preserve exact native aspect ratio across the full width so nothing stretches or distorts.
  const naturalHeight = Math.max(height, Math.round(width / aspectRatio))
  const overflowY = Math.max(0, naturalHeight - height)
  const videoTop = -Math.round(overflowY * focalY)

  const auraId = `${idPrefix}-v-aura`
  const sweepId = `${idPrefix}-v-sweep`
  const vertId = `${idPrefix}-v-vert`
  const sideId = `${idPrefix}-v-side`

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          { height: naturalHeight, left: 0, opacity, position: 'absolute', top: videoTop, width },
          videoMotionStyle,
        ]}
      >
        <VideoView
          allowsPictureInPicture={false}
          contentFit="cover"
          key={surfaceKey}
          nativeControls={false}
          player={player}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          surfaceType="textureView"
        />
      </Animated.View>

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, auraMotionStyle]}>
        <Svg pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
          <Defs>
            <RadialGradient cx="55%" cy="42%" id={auraId} r="60%">
              <Stop offset="0%" stopColor={accentColor} stopOpacity="0.22" />
              <Stop offset="60%" stopColor={accentColor} stopOpacity="0.07" />
              <Stop offset="100%" stopColor={colors.bg} stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Rect fill={`url(#${auraId})`} height="100" width="100" x="0" y="0" />
        </Svg>
      </Animated.View>

      {animate ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              height: height * 1.6,
              left: 0,
              position: 'absolute',
              top: -height * 0.25,
              width: 140,
            },
            sweepStyle,
          ]}
        >
          <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" width="100%">
            <Defs>
              <LinearGradient id={sweepId} x1="0" x2="1" y1="0" y2="0">
                <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
                <Stop offset="50%" stopColor={accentColor} stopOpacity="0.28" />
                <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Rect fill={`url(#${sweepId})`} height="100" width="100" x="0" y="0" />
          </Svg>
        </Animated.View>
      ) : null}

      <Svg pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id={vertId} x1="0" x2="0" y1="0" y2="1">
            <Stop offset="0%" stopColor={colors.bg} stopOpacity={String(topScrimOpacity)} />
            <Stop offset="22%" stopColor={colors.bg} stopOpacity="0.18" />
            <Stop offset="62%" stopColor={colors.bg} stopOpacity="0.28" />
            <Stop offset="88%" stopColor={colors.bg} stopOpacity="0.86" />
            <Stop offset="100%" stopColor={colors.bg} stopOpacity="1" />
          </LinearGradient>
          <LinearGradient id={sideId} x1="0" x2="1" y1="0" y2="0">
            <Stop offset="0%" stopColor={colors.bg} stopOpacity="0.62" />
            <Stop offset="22%" stopColor={colors.bg} stopOpacity="0.1" />
            <Stop offset="78%" stopColor={colors.bg} stopOpacity="0.1" />
            <Stop offset="100%" stopColor={colors.bg} stopOpacity="0.58" />
          </LinearGradient>
        </Defs>
        <Rect fill={`url(#${vertId})`} height="100" width="100" x="0" y="0" />
        <Rect fill={`url(#${sideId})`} height="100" width="100" x="0" y="0" />
      </Svg>
    </View>
  )
}

/**
 * Edge-to-edge looping video header backdrop sized to match natural video proportions
 * without stretching, with multi-stop obsidian feathering, optional UI-thread animation, and reduced-motion fallback.
 */
export const VideoHeaderBg = memo(function VideoHeaderBg({
  accentColor = colors.accent,
  animate = false,
  aspectRatio = VIDEO_ASPECT,
  focalY = 0.34,
  heightOffset = 250,
  idPrefix,
  opacity = 0.85,
  source = HEADER_VIDEO,
  topScrimOpacity = 0.52,
}: {
  accentColor?: string
  /** Adds subtle UI-thread Ken Burns breath, parallax drift, pulsing aura, and specular sheen sweep. */
  animate?: boolean
  /** Natural width/height ratio of the video source so height matches proportions without distortion. */
  aspectRatio?: number
  /** 0 aligns top edge of video, 0.5 centers vertically, 1 aligns bottom edge. */
  focalY?: number
  heightOffset?: number
  idPrefix: string
  opacity?: number
  source?: number
  topScrimOpacity?: number
}) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const reducedMotion = Boolean(useReducedMotion())

  if (!video || (reducedMotion && !animate)) {
    return (
      <AnimatedHeaderBg
        accentColor={accentColor}
        aspectRatio={1.5}
        idPrefix={idPrefix}
        source={FALLBACK_IMG}
        topScrimOpacity={topScrimOpacity}
      />
    )
  }

  const containerHeight = insets.top + heightOffset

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
      <VideoHeaderLayer
        accentColor={accentColor}
        animate={animate}
        aspectRatio={aspectRatio}
        focalY={focalY}
        height={containerHeight}
        idPrefix={idPrefix}
        opacity={opacity}
        reducedMotion={reducedMotion}
        source={source}
        topScrimOpacity={topScrimOpacity}
        width={width}
      />
    </View>
  )
})
