import { useFocusEffect } from 'expo-router'
import { memo, useCallback, useEffect, useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import Svg, { Rect } from 'react-native-svg'

const PIXEL = 2
const CAP_HEIGHT = 24
const SNOW_ZONE_HEIGHT = 48

type PixelRect = { color: string; h: number; w: number; x: number; y: number }

function snapEven(value: number) {
  return Math.round(value / PIXEL) * PIXEL
}

/** Deterministic integer hash in `[0, mod - 1]` so snow steps & icicles look hand-placed without randomness flicker. */
function hash(n: number, mod: number) {
  const v = Math.abs((n * 2654435761) ^ (n << 7)) % mod
  return v
}

function buildFrostCapPixels(width: number, side: 'left' | 'right'): PixelRect[] {
  if (width < 24) return []

  const rLeft = side === 'left' ? 25 : 6
  const rRight = side === 'left' ? 6 : 25
  const rects: PixelRect[] = []

  for (let x = 0; x < width; x += PIXEL) {
    const colW = Math.min(PIXEL, width - x)
    const sampleX = x + colW / 2
    let top = 2
    if (sampleX < rLeft) {
      const dx = rLeft - sampleX
      const curve = rLeft - Math.sqrt(Math.max(0, rLeft * rLeft - dx * dx))
      top = Math.min(14, 2 + snapEven(curve))
    } else if (sampleX > width - rRight) {
      const dx = sampleX - (width - rRight)
      const curve = rRight - Math.sqrt(Math.max(0, rRight * rRight - dx * dx))
      top = Math.min(14, 2 + snapEven(curve))
    }

    const colIdx = x / PIXEL
    const inCorner = sampleX < rLeft || sampleX > width - rRight
    const whiteH = inCorner ? 4 : hash(colIdx + (side === 'right' ? 41 : 7), 4) === 0 ? 6 : 4
    const shadeH = inCorner ? 2 : hash(colIdx + 19, 3) === 0 ? 4 : 2

    // Pure white pixel snow top
    rects.push({ color: '#F6FAFF', h: whiteH, w: colW, x, y: top })
    // Cool ice-blue stepped under-rim
    rects.push({ color: '#CBD7EB', h: shadeH, w: colW, x, y: top + whiteH })

    const rimBottom = top + whiteH + shadeH
    // Subtle dark pixel shadow edge for crisp contrast over dark glass & bright lime
    if (!inCorner && hash(colIdx + 11, 2) === 0) {
      rects.push({ color: '#8FA4C2', h: 1.5, w: colW, x, y: rimBottom })
    }

    // Hanging pixel icicles along straight top section
    if (sampleX > rLeft + 2 && sampleX < width - rRight - 2 && colIdx % 7 === (side === 'left' ? 2 : 4)) {
      const icicleLen = 4 + hash(colIdx * 3 + 5, 4) * 2
      rects.push({ color: '#EAF2FF', h: icicleLen - 2, w: colW, x, y: rimBottom })
      rects.push({ color: '#A9BDD8', h: 2, w: colW, x, y: rimBottom + icicleLen - 2 })
    }
  }

  return rects
}

/** Small crisp pixel holly leaves & twin berries matching the reference cap accent. */
function PixelHolly() {
  return (
    <Svg height={16} style={{ left: 16, position: 'absolute', top: -6, transform: [{ skewX: '22deg' }] }} width={22}>
      {/* Left leaf */}
      <Rect fill="#3B9B24" height={2} width={4} x={0} y={2} />
      <Rect fill="#6EE33B" height={2} width={6} x={2} y={4} />
      <Rect fill="#4DB82D" height={2} width={4} x={4} y={6} />
      <Rect fill="#2C7A19" height={2} width={2} x={2} y={6} />
      {/* Right leaf */}
      <Rect fill="#3B9B24" height={2} width={4} x={16} y={2} />
      <Rect fill="#6EE33B" height={2} width={6} x={12} y={4} />
      <Rect fill="#4DB82D" height={2} width={4} x={12} y={6} />
      <Rect fill="#2C7A19" height={2} width={2} x={16} y={6} />
      {/* Berries */}
      <Rect fill="#D92350" height={4} width={4} x={7} y={6} />
      <Rect fill="#FF4775" height={2} width={2} x={7} y={6} />
      <Rect fill="#D92350" height={4} width={4} x={11} y={7} />
      <Rect fill="#FF6E93" height={2} width={2} x={11} y={7} />
    </Svg>
  )
}

/**
 * Pixel-art snow cap and hanging icicles hugged onto the slanted `-22deg`
 * FloatingActions pill edge. Must sit inside an exact-height (`52px`) skewed wrapper
 * so the skew pivot matches the button body cleanly.
 */
export const ButtonFrostCap = memo(function ButtonFrostCap({
  holly = false,
  side,
}: {
  holly?: boolean
  side: 'left' | 'right'
}) {
  const [width, setWidth] = useState(0)
  const pixels = useMemo(() => buildFrostCapPixels(width, side), [side, width])

  return (
    <View
      onLayout={(event) => {
        const next = Math.round(event.nativeEvent.layout.width)
        if (next > 0 && Math.abs(next - width) > 2) setWidth(next)
      }}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { overflow: 'visible', transform: [{ skewX: '-22deg' }] }]}
    >
      {width > 0 ? (
        <View pointerEvents="none" style={{ left: 0, position: 'absolute', right: 0, top: -2 }}>
          <Svg height={CAP_HEIGHT} width={width}>
            {pixels.map((p, index) => (
              <Rect fill={p.color} height={p.h} key={index} width={p.w} x={p.x} y={p.y} />
            ))}
          </Svg>
          {holly ? <PixelHolly /> : null}
        </View>
      ) : null}
    </View>
  )
})

type FlakeSpec = {
  color: string
  delay: number
  drift: number
  duration: number
  leftPct: number
  size: number
  staticTop: number
}

const FLAKES: readonly FlakeSpec[] = [
  { color: '#FFFFFF', delay: 0, drift: 4, duration: 2400, leftPct: 6, size: 2, staticTop: 14 },
  { color: '#DCE7F7', delay: 420, drift: -3, duration: 2900, leftPct: 12, size: 1.5, staticTop: 28 },
  { color: '#FFFFFF', delay: 980, drift: 3, duration: 2200, leftPct: 18, size: 2, staticTop: 8 },
  { color: '#B4C4DA', delay: 200, drift: -4, duration: 3100, leftPct: 24, size: 1.5, staticTop: 22 },
  { color: '#FFFFFF', delay: 1350, drift: 2, duration: 2500, leftPct: 30, size: 2, staticTop: 34 },
  { color: '#E8F1FF', delay: 680, drift: -2, duration: 2700, leftPct: 36, size: 2, staticTop: 18 },
  { color: '#FFFFFF', delay: 150, drift: 4, duration: 2300, leftPct: 43, size: 1.5, staticTop: 10 },
  { color: '#B4C4DA', delay: 1120, drift: -3, duration: 3200, leftPct: 49, size: 2, staticTop: 30 },
  { color: '#FFFFFF', delay: 540, drift: 3, duration: 2600, leftPct: 55, size: 2, staticTop: 16 },
  { color: '#DCE7F7', delay: 1600, drift: -4, duration: 2800, leftPct: 61, size: 1.5, staticTop: 24 },
  { color: '#FFFFFF', delay: 310, drift: 2, duration: 2150, leftPct: 67, size: 2, staticTop: 12 },
  { color: '#E8F1FF', delay: 890, drift: -2, duration: 2950, leftPct: 73, size: 2, staticTop: 32 },
  { color: '#B4C4DA', delay: 1480, drift: 3, duration: 2450, leftPct: 79, size: 1.5, staticTop: 20 },
  { color: '#FFFFFF', delay: 740, drift: -3, duration: 2750, leftPct: 85, size: 2, staticTop: 9 },
  { color: '#FFFFFF', delay: 1210, drift: 4, duration: 2350, leftPct: 91, size: 2, staticTop: 27 },
  { color: '#DCE7F7', delay: 1800, drift: -2, duration: 3000, leftPct: 95, size: 1.5, staticTop: 17 },
  { color: '#FFFFFF', delay: 1950, drift: 2, duration: 2550, leftPct: 40, size: 2, staticTop: 26 },
  { color: '#E8F1FF', delay: 2250, drift: -3, duration: 2650, leftPct: 70, size: 2, staticTop: 19 },
]

function SnowFlake({ active, flake, reducedMotion }: { active: boolean; flake: FlakeSpec; reducedMotion: boolean }) {
  const progress = useSharedValue(0)

  useEffect(() => {
    if (reducedMotion || !active) {
      cancelAnimation(progress)
      return
    }
    progress.set(0)
    progress.set(
      withDelay(flake.delay, withRepeat(withTiming(1, { duration: flake.duration, easing: Easing.linear }), -1, false)),
    )
    return () => cancelAnimation(progress)
  }, [active, flake.delay, flake.duration, progress, reducedMotion])

  const style = useAnimatedStyle(() => {
    if (reducedMotion) {
      return {
        opacity: 0.75,
        transform: [{ translateX: 0 }, { translateY: flake.staticTop }],
      }
    }
    const y = interpolate(progress.value, [0, 1], [-4, SNOW_ZONE_HEIGHT])
    const x = interpolate(progress.value, [0, 0.5, 1], [0, flake.drift, 0])
    const opacity = interpolate(progress.value, [0, 0.16, 0.82, 1], [0, 0.92, 0.88, 0], Extrapolation.CLAMP)
    return {
      opacity,
      transform: [{ translateX: x }, { translateY: y }],
    }
  })

  return (
    <Animated.View
      style={[
        {
          backgroundColor: flake.color,
          height: flake.size,
          left: `${flake.leftPct}%`,
          position: 'absolute',
          top: 0,
          width: flake.size,
        },
        style,
      ]}
    />
  )
}

/** Gentle falling square snow pixels hovering directly above the floating Receive & Send buttons. */
export const FrostSnowfall = memo(function FrostSnowfall({ active = true }: { active?: boolean }) {
  const reducedMotion = Boolean(useReducedMotion())
  const [focused, setFocused] = useState(true)

  useFocusEffect(
    useCallback(() => {
      setFocused(true)
      return () => setFocused(false)
    }, []),
  )

  return (
    <View
      pointerEvents="none"
      style={{
        bottom: 48,
        height: SNOW_ZONE_HEIGHT,
        left: 0,
        overflow: 'hidden',
        position: 'absolute',
        right: 0,
      }}
    >
      {FLAKES.map((flake, index) => (
        <SnowFlake active={focused && active} flake={flake} key={index} reducedMotion={reducedMotion} />
      ))}
    </View>
  )
})
