import type * as ExpoVideo from 'expo-video'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn } from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'

import { CoinsVisual, type VisualProps } from '@/features/onboarding/ui/onboarding-ui-visuals'
import { colors, fonts, radius } from '@/shared/tokens'

/** expo-video is a native module. A build made before it was added doesn't have it, so fallback renders cleanly. */
let video: typeof ExpoVideo | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  video = require('expo-video') as typeof ExpoVideo
} catch {
  video = null
}

const COINS_CLIP = require('../../../../assets/videos/start-coins.mp4') as number
const VAULT_CLIP = require('../../../../assets/videos/start-vault.mp4') as number
const START_ECG_CLIP = require('../../../../assets/videos/start-pulse-ecg.mp4') as number
const SLIDE_2 = require('../../../../assets/videos/slide-2.mp4') as number

type ReelItem = { caption: string; id: string; source: number }

const REEL_ITEMS: readonly ReelItem[] = [
  {
    caption: 'Direct Solana execution · 0% Pulse fee',
    id: 'vault',
    source: VAULT_CLIP,
  },
  {
    caption: 'Your wallet signs every trade',
    id: 'coins',
    source: COINS_CLIP,
  },
]

/** Dissolves left, right, top, and bottom edges into `colors.bg` so video melts cleanly into the canvas. */
function EdgeDissolveOverlay({ height, id, width }: { height: number; id: string; width: number }) {
  const leftId = `dissolve-l-${id}`
  const rightId = `dissolve-r-${id}`
  const vertId = `dissolve-v-${id}`
  return (
    <Svg height={height} pointerEvents="none" style={StyleSheet.absoluteFill} width={width}>
      <Defs>
        <LinearGradient id={leftId} x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0.96} />
          <Stop offset="0.16" stopColor={colors.bg} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id={rightId} x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0.84" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0.96} />
        </LinearGradient>
        <LinearGradient id={vertId} x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0.86} />
          <Stop offset="0.16" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="0.62" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={0.98} />
        </LinearGradient>
      </Defs>
      <Rect fill={`url(#${leftId})`} height={height} width={width} />
      <Rect fill={`url(#${rightId})`} height={height} width={width} />
      <Rect fill={`url(#${vertId})`} height={height} width={width} />
    </Svg>
  )
}

export type OnboardingClipId = 'markets' | 'versus' | 'exits' | 'wallet'

const ONBOARDING_CLIPS: Record<OnboardingClipId, number> = {
  exits: SLIDE_2,
  markets: START_ECG_CLIP,
  versus: COINS_CLIP,
  wallet: VAULT_CLIP,
}

/**
 * Editorial full-bleed portrait video stage inspired by the Sign-in showcase.
 * Pure edge-dissolved looping video — zero floating boxes, zero neon badges.
 */
export function OnboardingVideoVisual({
  clipId,
  height,
  width,
}: VisualProps & {
  clipId: OnboardingClipId
}) {
  const source = ONBOARDING_CLIPS[clipId]
  if (!video) return <CoinsVisual height={height} width={width} />
  return <OnboardingVideoInner clipId={clipId} height={height} source={source} width={width} />
}

function OnboardingVideoInner({
  clipId,
  height,
  source,
  width,
}: VisualProps & {
  clipId: OnboardingClipId
  source: number
}) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const player = useVideoPlayer(source, (p) => {
    p.loop = true
    p.muted = true
    p.play()
  })

  const cardH = Math.max(280, height)
  const cardW = width

  return (
    <View style={{ alignItems: 'center', height: cardH, justifyContent: 'center', width: cardW }}>
      <View
        style={{
          backgroundColor: colors.bg,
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
        <EdgeDissolveOverlay height={cardH} id={`ob-${clipId}`} width={cardW} />
      </View>
    </View>
  )
}

function StartVideoReel({ height, width }: VisualProps) {
  const { useVideoPlayer, VideoView } = video as typeof ExpoVideo
  const [index, setIndex] = useState(0)
  const mountedRef = useRef(false)
  const singleItem = REEL_ITEMS.length <= 1

  const player = useVideoPlayer(REEL_ITEMS[0]!.source, (p) => {
    p.loop = singleItem
    p.muted = true
    p.play()
  })

  const advance = useCallback(() => {
    if (singleItem) return
    setIndex((prev) => (prev + 1) % REEL_ITEMS.length)
  }, [singleItem])

  const current = REEL_ITEMS[index]!

  useEffect(() => {
    if (singleItem) return
    const sub = player.addListener('playToEnd', advance)
    const fallback = setTimeout(advance, 6500)
    return () => {
      sub.remove()
      clearTimeout(fallback)
    }
  }, [advance, current, index, player, singleItem])

  useEffect(() => {
    if (singleItem) return
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    let active = true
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
  const cardH = Math.max(260, height)

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Pressable disabled={singleItem} onPress={advance} style={{ height: cardH, width: cardW }}>
        <View
          style={{
            backgroundColor: colors.bg,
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

          <EdgeDissolveOverlay height={cardH} id="start-reel" width={cardW} />

          <Animated.View
            entering={FadeIn.duration(260)}
            key={`meta-${current.id}`}
            pointerEvents="none"
            style={{
              flex: 1,
              justifyContent: 'flex-end',
              paddingBottom: 12,
              paddingHorizontal: 24,
            }}
          >
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: colors.textMuted,
                  fontFamily: fonts.medium,
                  fontSize: 13.5,
                  lineHeight: 18,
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
                          backgroundColor: active ? colors.text : 'rgba(255,255,255,0.22)',
                          borderRadius: radius.pill,
                          height: 4,
                          width: active ? 18 : 5,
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
