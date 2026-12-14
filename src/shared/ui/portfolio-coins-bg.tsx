import type * as ExpoVideo from 'expo-video'
import { useFocusEffect } from 'expo-router'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'
import { useReducedMotion } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { colors } from '@/shared/tokens'
import { RibbonWave } from '@/shared/ui/ribbon-wave'

let video: typeof ExpoVideo | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  video = require('expo-video') as typeof ExpoVideo
} catch {
  video = null
}

const PORTFOLIO_COINS = require('../../../assets/videos/portfolio-coins.mp4') as number

function CoinsVideoLayer({ dimmed }: { dimmed: boolean }) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const [surfaceKey, setSurfaceKey] = useState(0)
  const wasBackgroundedRef = useRef(false)

  const focusedRef = useRef(true)
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const player = useVideoPlayer(PORTFOLIO_COINS, (p) => {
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

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#111214', overflow: 'hidden' }]}>
      <View
        pointerEvents="none"
        style={{
          height: 192,
          position: 'absolute',
          right: -6,
          top: -22,
          width: 198,
        }}
      >
        <VideoView
          allowsPictureInPicture={false}
          contentFit="contain"
          key={surfaceKey}
          nativeControls={false}
          player={player}
          pointerEvents="none"
          surfaceType="textureView"
          style={[styles.video, { opacity: dimmed ? 0.36 : 0.94 }]}
        />
        <Svg pointerEvents="none" preserveAspectRatio="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="leftSeam" x1="0" x2="1" y1="0" y2="0">
              <Stop offset="0" stopColor="#111214" stopOpacity="1" />
              <Stop offset="0.1" stopColor="#111214" stopOpacity="0.88" />
              <Stop offset="0.32" stopColor="#111214" stopOpacity="0.28" />
              <Stop offset="0.55" stopColor="#111214" stopOpacity="0" />
              <Stop offset="0.88" stopColor="#111214" stopOpacity="0" />
              <Stop offset="1" stopColor="#111214" stopOpacity="0.45" />
            </LinearGradient>
            <LinearGradient id="verticalSeam" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor="#111214" stopOpacity="1" />
              <Stop offset="0.16" stopColor="#111214" stopOpacity="0.18" />
              <Stop offset="0.3" stopColor="#111214" stopOpacity="0" />
              <Stop offset="0.74" stopColor="#111214" stopOpacity="0" />
              <Stop offset="0.9" stopColor="#111214" stopOpacity="0.45" />
              <Stop offset="1" stopColor="#111214" stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect fill="url(#leftSeam)" height="100" width="100" x="0" y="0" />
          <Rect fill="url(#verticalSeam)" height="100" width="100" x="0" y="0" />
        </Svg>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  video: {
    height: 192,
    width: 198,
  },
})

/**
 * Continuous seamless rotating crypto coins video backdrop for the Home Portfolio Balance card.
 * Uses a seamless ping-pong MP4 loop (`p.loop = true`, zero fade), mixes with external audio,
 * and falls back cleanly to `RibbonWave` if `expo-video` or reduced motion prevents playback.
 */
export const PortfolioCoinsBg = memo(function PortfolioCoinsBg({ dimmed = false }: { dimmed?: boolean }) {
  const reducedMotion = Boolean(useReducedMotion())
  if (!video || reducedMotion) return <RibbonWave color={colors.accent} />
  return <CoinsVideoLayer dimmed={dimmed} />
})
