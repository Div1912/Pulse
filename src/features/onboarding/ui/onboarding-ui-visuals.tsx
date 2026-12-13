import { KeyRound } from 'lucide-react-native'
import { useEffect, useMemo } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg'

import { colors, fonts, radius, text } from '@/shared/tokens'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'

// Original Pulse artwork, drawn in code: every ticker, price and level here is made up (illustration only).
// One calm loop per page. With "reduce motion" on, the loops hold still at a mid pose.

export type VisualProps = { height: number; width: number }

const PAD = 28
const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedPath = Animated.createAnimatedComponent(Path)

/** A 0→1 loop on the UI thread. `reverse` makes it breathe (0→1→0); otherwise it restarts at 0. */
function useLoop(duration: number, { delay = 0, reverse = false }: { delay?: number; reverse?: boolean } = {}) {
  const reduce = useReducedMotion()
  const value = useSharedValue(0.5)
  useEffect(() => {
    if (reduce) {
      value.value = 0.5
      return
    }
    value.value = 0
    value.value = withDelay(
      delay,
      withRepeat(withTiming(1, { duration, easing: reverse ? Easing.inOut(Easing.sin) : Easing.linear }), -1, reverse),
    )
  }, [delay, duration, reduce, reverse, value])
  return value
}

/** Soft accent glow and two hairline rings behind each visual. Restrained on purpose (UI Constitution). */
function Backdrop({ height, width }: VisualProps) {
  const breathe = useLoop(4200, { reverse: true })
  const outer = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(breathe.value, [0, 1], [0.97, 1.04]) }] }))
  const inner = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(breathe.value, [0, 1], [1.03, 0.97]) }] }))
  const cx = width / 2
  const cy = height / 2
  const R = Math.min(width, height) * 0.46
  const ring = (radiusPx: number) => ({
    borderColor: colors.hairline,
    borderRadius: radiusPx,
    borderWidth: 1,
    height: radiusPx * 2,
    left: cx - radiusPx,
    position: 'absolute' as const,
    top: cy - radiusPx,
    width: radiusPx * 2,
  })
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height={height} width={width}>
        <Defs>
          <RadialGradient cx="50%" cy="50%" id="glow" r="50%">
            <Stop offset="0" stopColor={colors.accent} stopOpacity={0.16} />
            <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={cx} cy={cy} fill="url(#glow)" r={R * 1.35} />
      </Svg>
      <Animated.View style={[ring(R), outer]} />
      <Animated.View style={[ring(R * 0.62), inner]} />
    </View>
  )
}

/** The picture fades into the screen colour where the title starts. */
export function VisualFade({ height = 96, width }: { height?: number; width: number }) {
  return (
    <Svg height={height} pointerEvents="none" style={{ bottom: 0, left: 0, position: 'absolute' }} width={width}>
      <Defs>
        <LinearGradient id="fade" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Path d={`M0 0 H${width} V${height} H0 Z`} fill="url(#fade)" />
    </Svg>
  )
}

// ---- 1. See it first: tokens that bob, each with its safety check ----

const coins: readonly {
  delay: number
  id: string
  label: SafetyLabel
  letter: string
  size: number
  x: number
  y: number
}[] = [
  { delay: 0, id: 'kite', label: 'Safe', letter: 'K', size: 92, x: 0.3, y: 0.34 },
  { delay: 500, id: 'frog', label: 'Risky', letter: 'F', size: 72, x: 0.72, y: 0.22 },
  { delay: 1000, id: 'orbit', label: 'Danger', letter: 'O', size: 64, x: 0.66, y: 0.66 },
  { delay: 1500, id: 'sol', label: 'Safe', letter: 'S', size: 56, x: 0.2, y: 0.76 },
]

const ringOf: Record<SafetyLabel, string> = {
  Danger: colors.dangerFg,
  Risky: colors.riskyFg,
  Safe: colors.safeFg,
  Unknown: colors.unknownFg,
}

function Coin({ coin, height, width }: { coin: (typeof coins)[number] } & VisualProps) {
  const bob = useLoop(2800, { delay: coin.delay, reverse: true })
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(bob.value, [0, 1], [-7, 7]) },
      { rotate: `${interpolate(bob.value, [0, 1], [-3, 3])}deg` },
    ],
  }))
  const { size } = coin
  return (
    <Animated.View
      style={[
        {
          alignItems: 'center',
          gap: 8,
          left: coin.x * width - size / 2,
          position: 'absolute',
          top: coin.y * height - size / 2,
        },
        style,
      ]}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.surface2,
          borderColor: ringOf[coin.label],
          borderRadius: size / 2,
          borderWidth: 2,
          height: size,
          justifyContent: 'center',
          width: size,
        }}
      >
        <View
          style={{
            borderColor: colors.hairline,
            borderRadius: (size - 14) / 2,
            borderWidth: 1,
            height: size - 14,
            position: 'absolute',
            width: size - 14,
          }}
        />
        <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: size * 0.4 }}>{coin.letter}</Text>
      </View>
      <SafetyPill label={coin.label} />
    </Animated.View>
  )
}

export function CoinsVisual(props: VisualProps) {
  return (
    <View style={props}>
      <Backdrop {...props} />
      {coins.map((coin) => (
        <Coin coin={coin} key={coin.id} {...props} />
      ))}
    </View>
  )
}

// ---- 2. Exit first: a price line that rises and hits the take-profit level ----

const POINTS = 48
const curve = (t: number) =>
  Math.min(0.95, Math.max(0.05, 0.34 + 0.46 * t + 0.07 * Math.sin(t * 11) - 0.05 * Math.sin(t * 5)))
const TP_AT = 0.86
const SL_AT = 0.16

export function ExitVisual({ height, width }: VisualProps) {
  const cw = width - PAD * 2
  const ch = Math.min(height - 90, 230)
  const top = (height - ch) / 2
  const line = useMemo(() => {
    const xs: number[] = []
    const ys: number[] = []
    const cum: number[] = [0]
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1)
      xs.push(PAD + t * cw)
      ys.push(top + (1 - curve(t)) * ch)
      if (i > 0) cum.push(cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!))
    }
    const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${ys[i]!.toFixed(1)}`).join(' ')
    return { cum, d, length: cum[POINTS - 1]!, xs, ys }
  }, [ch, cw, top])

  const p = useLoop(6000)
  const draw = useDerivedValue(() => Math.min(1, p.value / 0.74))
  const group = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0, 0.04, 0.92, 1], [0, 1, 1, 0]) }))
  const pathProps = useAnimatedProps(() => ({ strokeDashoffset: line.length * (1 - draw.value) }))
  const dotProps = useAnimatedProps(() => {
    const s = draw.value * line.length
    let i = 1
    while (i < line.cum.length - 1 && line.cum[i]! < s) i++
    const a = line.cum[i - 1]!
    const b = line.cum[i]!
    const f = b > a ? (s - a) / (b - a) : 0
    return {
      cx: line.xs[i - 1]! + (line.xs[i]! - line.xs[i - 1]!) * f,
      cy: line.ys[i - 1]! + (line.ys[i]! - line.ys[i - 1]!) * f,
    }
  })
  const haloProps = useAnimatedProps(() => {
    const s = draw.value * line.length
    let i = 1
    while (i < line.cum.length - 1 && line.cum[i]! < s) i++
    const a = line.cum[i - 1]!
    const b = line.cum[i]!
    const f = b > a ? (s - a) / (b - a) : 0
    const pulse = (p.value * 6) % 1
    return {
      cx: line.xs[i - 1]! + (line.xs[i]! - line.xs[i - 1]!) * f,
      cy: line.ys[i - 1]! + (line.ys[i]! - line.ys[i - 1]!) * f,
      opacity: 0.35 * (1 - pulse),
      r: 6 + 14 * pulse,
    }
  })
  const hit = useAnimatedStyle(() => ({ opacity: interpolate(draw.value, [0.92, 1], [0, 1]) }))

  const tpY = top + (1 - TP_AT) * ch
  const slY = top + (1 - SL_AT) * ch
  return (
    <View style={{ height, width }}>
      <Backdrop height={height} width={width} />
      <Svg height={height} width={width}>
        <Path
          d={`M${PAD} ${tpY} H${PAD + cw}`}
          stroke={colors.accent}
          strokeDasharray="4 6"
          strokeOpacity={0.5}
          strokeWidth={1.5}
        />
        <Path
          d={`M${PAD} ${slY} H${PAD + cw}`}
          stroke={colors.down}
          strokeDasharray="4 6"
          strokeOpacity={0.5}
          strokeWidth={1.5}
        />
      </Svg>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, group]}>
        <Svg height={height} width={width}>
          <AnimatedPath
            animatedProps={pathProps}
            d={line.d}
            fill="none"
            stroke={colors.accent}
            strokeDasharray={`${line.length} ${line.length}`}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={3.5}
          />
          <AnimatedCircle animatedProps={haloProps} fill={colors.accent} />
          <AnimatedCircle animatedProps={dotProps} fill={colors.accent} r={6} />
        </Svg>
      </Animated.View>
      <Text style={[text.label, { color: colors.accent, left: PAD, position: 'absolute', top: tpY - 24 }]}>
        Take profit +50%
      </Text>
      <Text style={[text.label, { color: colors.dangerFg, left: PAD, position: 'absolute', top: slY + 6 }]}>
        Stop loss −20%
      </Text>
      <Animated.View
        style={[
          {
            backgroundColor: colors.safeBg,
            borderRadius: radius.pill,
            paddingHorizontal: 12,
            paddingVertical: 4,
            position: 'absolute',
            right: PAD,
            top: tpY - 30,
          },
          hit,
        ]}
      >
        <Text style={[text.label, { color: colors.safeFg }]}>Sold at your level</Text>
      </Animated.View>
    </View>
  )
}

// ---- 3. Call the next candle: candles appear, then the next one is a dashed question ----

// open, close, high, low as a share of the chart height (0 bottom, 1 top).
const candles: readonly (readonly [number, number, number, number])[] = [
  [0.4, 0.48, 0.52, 0.36],
  [0.48, 0.44, 0.53, 0.4],
  [0.44, 0.55, 0.58, 0.42],
  [0.55, 0.52, 0.6, 0.47],
  [0.52, 0.62, 0.66, 0.5],
  [0.62, 0.58, 0.67, 0.54],
  [0.58, 0.7, 0.73, 0.56],
  [0.7, 0.66, 0.76, 0.62],
]
const CANDLE_W = 18

function CandleView({
  ch,
  index,
  left,
  p,
  top,
}: {
  ch: number
  index: number
  left: number
  p: SharedValue<number>
  top: number
}) {
  const [o, c, h, l] = candles[index]!
  const up = c >= o
  const y = (v: number) => top + (1 - v) * ch
  const style = useAnimatedStyle(() => {
    const start = index * 0.06
    return {
      opacity: interpolate(p.value, [start, start + 0.05, 0.9, 0.98], [0, 1, 1, 0], 'clamp'),
      transform: [{ scaleY: interpolate(p.value, [start, start + 0.06], [0.6, 1], 'clamp') }],
    }
  })
  const color = up ? colors.up : colors.down
  return (
    <Animated.View style={[{ left, position: 'absolute', top: y(h), height: y(l) - y(h), width: CANDLE_W }, style]}>
      <View style={{ alignSelf: 'center', backgroundColor: color, height: '100%', width: 2 }} />
      <View
        style={{
          backgroundColor: color,
          borderRadius: 3,
          height: Math.max(4, Math.abs(y(c) - y(o))),
          position: 'absolute',
          top: Math.min(y(c), y(o)) - y(h),
          width: CANDLE_W,
        }}
      />
    </Animated.View>
  )
}

export function CandlesVisual({ height, width }: VisualProps) {
  const ch = Math.min(height - 120, 210)
  const top = (height - ch) / 2 - 10
  const gap = (width - PAD * 2 - CANDLE_W * (candles.length + 1)) / candles.length
  const step = CANDLE_W + gap
  const p = useLoop(6400)
  const q = useLoop(1500, { reverse: true })
  const lastClose = candles[candles.length - 1]![1]
  const ghostLeft = PAD + candles.length * step
  const y = (v: number) => {
    'worklet'
    return top + (1 - v) * ch
  }
  const ghost = useAnimatedStyle(() => {
    const close = interpolate(q.value, [0, 1], [0.86, 0.5])
    const a = y(Math.max(close, lastClose))
    const b = y(Math.min(close, lastClose))
    return {
      borderColor: interpolateColor(q.value, [0, 1], [colors.up, colors.down]),
      height: Math.max(6, b - a),
      opacity: interpolate(p.value, [0.5, 0.6, 0.9, 0.98], [0, 1, 1, 0], 'clamp'),
      top: a,
    }
  })
  const mark = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0.5, 0.6, 0.9, 0.98], [0, 1, 1, 0], 'clamp'),
  }))
  return (
    <View style={{ height, width }}>
      <Backdrop height={height} width={width} />
      {candles.map((_, i) => (
        <CandleView ch={ch} index={i} key={i} left={PAD + i * step} p={p} top={top} />
      ))}
      <Animated.View
        style={[
          {
            borderRadius: 4,
            borderStyle: 'dashed',
            borderWidth: 2,
            left: ghostLeft,
            position: 'absolute',
            width: CANDLE_W,
          },
          ghost,
        ]}
      />
      <Animated.Text
        style={[
          {
            color: colors.text,
            fontFamily: fonts.serif,
            fontSize: 28,
            left: ghostLeft + 3,
            position: 'absolute',
            top: top - 38,
          },
          mark,
        ]}
      >
        ?
      </Animated.Text>
      <View
        style={{
          bottom: 22,
          flexDirection: 'row',
          gap: 8,
          justifyContent: 'center',
          left: 0,
          position: 'absolute',
          right: 0,
        }}
      >
        {['1 min', '5 min', '10 min'].map((label) => (
          <View
            key={label}
            style={{
              backgroundColor: colors.surface2,
              borderRadius: radius.pill,
              paddingHorizontal: 14,
              paddingVertical: 6,
            }}
          >
            <Text style={[text.label, { color: colors.textMuted }]}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

// ---- 4. Your keys, your control: a shield with ripples ----

function Ripple({ cx, cy, delay, size }: { cx: number; cy: number; delay: number; size: number }) {
  const t = useLoop(3600, { delay })
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.15, 1], [0, 0.4, 0]),
    transform: [{ scale: interpolate(t.value, [0, 1], [0.55, 1.6]) }],
  }))
  return (
    <Animated.View
      style={[
        {
          borderColor: colors.accent,
          borderRadius: size / 2,
          borderWidth: 1.5,
          height: size,
          left: cx - size / 2,
          position: 'absolute',
          top: cy - size / 2,
          width: size,
        },
        style,
      ]}
    />
  )
}

export function KeysVisual({ height, width }: VisualProps) {
  const bob = useLoop(3200, { reverse: true })
  const float = useAnimatedStyle(() => ({ transform: [{ translateY: interpolate(bob.value, [0, 1], [-6, 6]) }] }))
  const cx = width / 2
  const cy = height / 2 - 6
  const w = 132
  const h = 154
  return (
    <View style={{ height, width }}>
      <Backdrop height={height} width={width} />
      {[0, 1200, 2400].map((delay) => (
        <Ripple cx={cx} cy={cy} delay={delay} key={delay} size={150} />
      ))}
      <Animated.View style={[{ left: cx - w / 2, position: 'absolute', top: cy - h / 2 }, float]}>
        <Svg height={h} viewBox="0 0 120 140" width={w}>
          <Path
            d="M60 6 L110 24 V66 C110 100 88 124 60 134 C32 124 10 100 10 66 V24 Z"
            fill={colors.surface2}
            stroke={colors.accent}
            strokeLinejoin="round"
            strokeOpacity={0.9}
            strokeWidth={3}
          />
          <Path
            d="M60 18 L100 32 V66 C100 94 82 114 60 123 C38 114 20 94 20 66 V32 Z"
            fill="none"
            stroke={colors.hairline}
            strokeWidth={1.5}
          />
        </Svg>
        <View
          style={{
            alignItems: 'center',
            bottom: 0,
            justifyContent: 'center',
            left: 0,
            position: 'absolute',
            right: 0,
            top: 4,
          }}
        >
          <KeyRound color={colors.accent} size={46} strokeWidth={1.6} />
        </View>
      </Animated.View>
    </View>
  )
}
