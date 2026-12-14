import type * as ExpoVideo from 'expo-video'
import { useFocusEffect } from 'expo-router'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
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
  focalY,
  height,
  idPrefix,
  opacity,
  topScrimOpacity,
  width,
}: {
  accentColor: string
  focalY: number
  height: number
  idPrefix: string
  opacity: number
  topScrimOpacity: number
  width: number
}) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const [surfaceKey, setSurfaceKey] = useState(0)
  const wasBackgroundedRef = useRef(false)
  const focusedRef = useRef(true)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const player = useVideoPlayer(HEADER_VIDEO, (p) => {
    p.loop = true
    p.muted = true
    p.audioMixingMode = 'mixWithOthers'
    p.play()
  })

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
      return () => {
        focusedRef.current = false
        scheduleSync(false)
      }
    }, [scheduleSync]),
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

  // Preserve exact native aspect ratio across the full width so nothing stretches or distorts.
  const naturalHeight = Math.max(height, Math.round(width / VIDEO_ASPECT))
  const overflowY = Math.max(0, naturalHeight - height)
  const videoTop = -Math.round(overflowY * focalY)

  const auraId = `${idPrefix}-v-aura`
  const vertId = `${idPrefix}-v-vert`
  const sideId = `${idPrefix}-v-side`

  return (
    <View style={StyleSheet.absoluteFill}>
      <View style={{ height: naturalHeight, left: 0, opacity, position: 'absolute', top: videoTop, width }}>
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
      </View>

      <Svg pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
        <Defs>
          <RadialGradient cx="55%" cy="42%" id={auraId} r="60%">
            <Stop offset="0%" stopColor={accentColor} stopOpacity="0.18" />
            <Stop offset="60%" stopColor={accentColor} stopOpacity="0.06" />
            <Stop offset="100%" stopColor={colors.bg} stopOpacity="0" />
          </RadialGradient>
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
        <Rect fill={`url(#${auraId})`} height="100" width="100" x="0" y="0" />
        <Rect fill={`url(#${vertId})`} height="100" width="100" x="0" y="0" />
        <Rect fill={`url(#${sideId})`} height="100" width="100" x="0" y="0" />
      </Svg>
    </View>
  )
}

/**
 * Edge-to-edge looping video header backdrop sized to match natural portrait video proportions
 * without stretching, with multi-stop obsidian feathering and native reduced-motion fallback.
 */
export const VideoHeaderBg = memo(function VideoHeaderBg({
  accentColor = colors.accent,
  focalY = 0.34,
  heightOffset = 250,
  idPrefix,
  opacity = 0.85,
  topScrimOpacity = 0.52,
}: {
  accentColor?: string
  /** 0 aligns top edge of portrait video, 0.5 centers vertically, 1 aligns bottom edge. */
  focalY?: number
  heightOffset?: number
  idPrefix: string
  opacity?: number
  topScrimOpacity?: number
}) {
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const reducedMotion = Boolean(useReducedMotion())

  if (!video || reducedMotion) {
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
        focalY={focalY}
        height={containerHeight}
        idPrefix={idPrefix}
        opacity={opacity}
        topScrimOpacity={topScrimOpacity}
        width={width}
      />
    </View>
  )
})
