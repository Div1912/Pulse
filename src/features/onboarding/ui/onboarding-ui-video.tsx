import type * as ExpoVideo from 'expo-video'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native'
import Animated, { FadeIn, interpolate, useAnimatedStyle } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import {
  Backdrop,
  CoinsVisual,
  ExitVisual,
  OrbitingSafetyBadges,
  useLoop,
  type VisualProps,
} from '@/features/onboarding/ui/onboarding-ui-visuals'
import { colors, fonts, radius, text } from '@/shared/tokens'

/** expo-video is a native module. A build made before it was added doesn't have it, so the code animations stand in. */
let video: typeof ExpoVideo | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  video = require('expo-video') as typeof ExpoVideo
} catch {
  video = null
}

const COINS_CLIP = require('../../../../assets/videos/start-coins.mp4') as number
const VAULT_CLIP = require('../../../../assets/videos/start-vault.mp4') as number
const SLIDE_1 = require('../../../../assets/videos/slide-1.mp4') as number
const SLIDE_2 = require('../../../../assets/videos/slide-2.mp4') as number

/** Width / height of each encoded clip (720x1024 and 720x822). */
const ASPECT_1 = 720 / 1024
const ASPECT_2 = 720 / 822

type ReelItem =
  | { caption: string; id: string; source: number; tag: string; type: 'video' }
  | { blur?: number; caption: string; id: string; source: ImageSourcePropType; tag: string; type: 'image' }

// Start showcase reel — sequential portrait clips matched to Pulse palette.
const REEL_ITEMS: readonly ReelItem[] = [
  {
    caption: 'Self-custodial · Your wallet signs every trade',
    id: 'coins',
    source: COINS_CLIP,
    tag: '0% PULSE FEE',
    type: 'video',
  },
  {
    caption: 'Your keys, secured · Trade across markets cleanly',
    id: 'vault',
    source: VAULT_CLIP,
    tag: 'PULSE VAULT',
    type: 'video',
  },
]

/** Dissolves left, right, top, and bottom edges into `colors.bg` so media melts cleanly into the screen. */
function EdgeDissolveOverlay({ height, id, width }: { height: number; id: string; width: number }) {
  const leftId = `dissolve-l-${id}`
  const rightId = `dissolve-r-${id}`
  const vertId = `dissolve-v-${id}`
  return (
    <Svg height={height} pointerEvents="none" style={StyleSheet.absoluteFill} width={width}>
      <Defs>
        <LinearGradient id={leftId} x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0.96} />
          <Stop offset="0.18" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id={rightId} x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0.82" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0.96} />
        </LinearGradient>
        <LinearGradient id={vertId} x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0.88} />
          <Stop offset="0.16" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="0.68" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0.98} />
        </LinearGradient>
      </Defs>
      <Rect fill={`url(#${leftId})`} height={height} width={width} />
      <Rect fill={`url(#${rightId})`} height={height} width={width} />
      <Rect fill={`url(#${vertId})`} height={height} width={width} />
    </Svg>
  )
}

function AnimatedHeaderSlide({ item }: { item: Extract<ReelItem, { type: 'image' }> }) {
  const drift = useLoop(4400, { reverse: true })
  const motion = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(drift.value, [0, 1], [1.06, 1.18]) },
      { translateX: interpolate(drift.value, [0, 1], [-14, 14]) },
      { translateY: interpolate(drift.value, [0, 1], [-6, 6]) },
    ],
  }))

  return (
    <Animated.View entering={FadeIn.duration(420)} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, motion]}>
        <Image blurRadius={item.blur ?? 0} resizeMode="cover" source={item.source} style={StyleSheet.absoluteFill} />
      </Animated.View>
    </Animated.View>
  )
}

function ClipVisual({
  aspect,
  badgeLabel,
  extraOverlay,
  height,
  id,
  source,
  width,
}: VisualProps & {
  aspect: number
  badgeLabel: string
  extraOverlay?: ReactNode
  id: string
  source: number
}) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
    p.play()
  })

  const maxCardH = Math.round(height * 0.84)
  const rawCardW = Math.min(284, Math.round(width * 0.72))
  const cardH = Math.min(maxCardH, Math.round(rawCardW / aspect))
  const cardW = Math.round(cardH * aspect)

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Backdrop height={height} id={id} width={width} />
      <View
        style={{
          backgroundColor: colors.bg,
          borderRadius: 24,
          height: cardH,
          overflow: 'hidden',
          width: cardW,
        }}
      >
        <VideoView
          allowsPictureInPicture={false}
          contentFit="cover"
          nativeControls={false}
          player={player}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          surfaceType="textureView"
        />
        <EdgeDissolveOverlay height={cardH} id={id} width={cardW} />
        <View
          pointerEvents="none"
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(8,12,10,0.72)',
            borderColor: 'rgba(97,238,129,0.28)',
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            left: 14,
            paddingHorizontal: 10,
            paddingVertical: 4,
            position: 'absolute',
            top: 14,
          }}
        >
          <View style={{ backgroundColor: colors.accent, borderRadius: 3, height: 6, width: 6 }} />
          <Text style={[text.micro, { color: colors.safeFg, fontFamily: fonts.bold, letterSpacing: 0.6 }]}>
            {badgeLabel}
          </Text>
        </View>
      </View>
      {extraOverlay}
    </View>
  )
}

export const ClipOneVisual = (props: VisualProps) =>
  video ? (
    <ClipVisual
      {...props}
      aspect={ASPECT_1}
      badgeLabel="LIVE FEED"
      extraOverlay={<OrbitingSafetyBadges {...props} />}
      id="clip-1"
      source={SLIDE_1}
    />
  ) : (
    <CoinsVisual {...props} />
  )

export const ClipTwoVisual = (props: VisualProps) =>
  video ? (
    <ClipVisual {...props} aspect={ASPECT_2} badgeLabel="AUTO EXIT · TP / SL" id="clip-2" source={SLIDE_2} />
  ) : (
    <ExitVisual {...props} />
  )

function StartVideoReel({ height, width }: VisualProps) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const [index, setIndex] = useState(0)
  const mountedRef = useRef(false)
  const singleItem = REEL_ITEMS.length <= 1

  const player = useVideoPlayer(COINS_CLIP, (p) => {
    p.loop = singleItem
    p.muted = true
    p.play()
  })

  const advance = useCallback(() => {
    if (singleItem) return
    setIndex((prev) => (prev + 1) % REEL_ITEMS.length)
  }, [singleItem])

  const current = REEL_ITEMS[index]!

  // When multiple items are configured, advance sequentially across videos and animated images.
  useEffect(() => {
    if (singleItem) return
    if (current.type === 'image') {
      const timer = setTimeout(advance, 3600)
      return () => clearTimeout(timer)
    }
    const sub = player.addListener('playToEnd', advance)
    const fallback = setTimeout(advance, 6500)
    return () => {
      sub.remove()
      clearTimeout(fallback)
    }
  }, [advance, current, index, player, singleItem])

  // Switch media source cleanly when index changes in multi-item mode (skip redundant mount reload).
  useEffect(() => {
    if (singleItem) return
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    let active = true
    if (current.type === 'image') {
      player.pause()
      return () => {
        active = false
      }
    }
    void player
      .replaceAsync(current.source)
      .then(() => {
        if (active) player.play()
      })
      .catch(() => {
        if (active) player.play()
      })
    return () => {
      active = false
    }
  }, [current, player, singleItem])

  const cardW = width
  const cardH = Math.max(300, height)

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Pressable disabled={singleItem} onPress={advance} style={{ height: cardH, width: cardW }}>
        <View
          style={{
            backgroundColor: colors.bg,
            borderRadius: 24,
            height: cardH,
            overflow: 'hidden',
            width: cardW,
          }}
        >
          <View style={[StyleSheet.absoluteFill, { opacity: current.type === 'video' ? 1 : 0 }]}>
            <VideoView
              allowsPictureInPicture={false}
              contentFit="cover"
              nativeControls={false}
              player={player}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
              surfaceType="textureView"
            />
          </View>

          {current.type === 'image' ? <AnimatedHeaderSlide item={current} key={current.id} /> : null}

          <EdgeDissolveOverlay height={cardH} id="start-reel" width={cardW} />

          <Animated.View
            entering={FadeIn.duration(300)}
            key={`meta-${current.id}`}
            pointerEvents="none"
            style={{
              flex: 1,
              justifyContent: 'flex-end',
              paddingBottom: 14,
              paddingHorizontal: 22,
            }}
          >
            <View style={{ alignItems: 'center', gap: 8 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: 'rgba(8,10,9,0.72)',
                  borderColor: 'rgba(97,238,129,0.24)',
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  flexDirection: 'row',
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                }}
              >
                <View style={{ backgroundColor: colors.accent, borderRadius: 3, height: 6, width: 6 }} />
                <Text style={[text.micro, { color: colors.safeFg, fontFamily: fonts.bold, letterSpacing: 0.7 }]}>
                  {current.tag}
                </Text>
              </View>
              <Text
                numberOfLines={2}
                style={{
                  color: colors.text,
                  fontFamily: fonts.semibold,
                  fontSize: 15,
                  lineHeight: 20,
                  textAlign: 'center',
                }}
              >
                {current.caption}
              </Text>
              {REEL_ITEMS.length > 1 ? (
                <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5, justifyContent: 'center' }}>
                  {REEL_ITEMS.map((item, i) => {
                    const active = i === index
                    return (
                      <View
                        key={item.id}
                        style={{
                          backgroundColor: active ? colors.accent : 'rgba(255,255,255,0.24)',
                          borderRadius: 3,
                          height: 4,
                          width: active ? 20 : 5,
                        }}
                      />
                    )
                  })}
                </View>
              ) : null}
            </View>
          </Animated.View>
        </View>
      </Pressable>
    </View>
  )
}

export const StartShowcaseCard = (props: VisualProps) =>
  video ? <StartVideoReel {...props} /> : <CoinsVisual {...props} />
