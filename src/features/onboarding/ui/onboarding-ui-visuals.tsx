import { KeyRound } from 'lucide-react-native'
import { useEffect, useMemo, type ReactNode } from 'react'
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
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg'

import { colors, fonts, radius, text } from '@/shared/tokens'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'

export type VisualProps = { height: number; width: number }

const AnimatedCircle = Animated.createAnimatedComponent(Circle)
const AnimatedPath = Animated.createAnimatedComponent(Path)

/** A 0->1 loop on the UI thread. `reverse` makes it breathe cleanly; respects reduced motion. */
export function useLoop(duration: number, { delay = 0, reverse = false }: { delay?: number; reverse?: boolean } = {}) {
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

/** Deep radial emerald aura + concentric orbital rings framing each hero centerpiece. */
export function Backdrop({ height, id, width }: VisualProps & { id: string }) {
  const breathe = useLoop(4600, { reverse: true })
  const outer = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(breathe.value, [0, 1], [0.97, 1.04]) }] }))
  const inner = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(breathe.value, [0, 1], [1.03, 0.97]) }] }))
  const cx = width / 2
  const cy = height * 0.52
  const R = Math.min(width, height) * 0.48
  const ring = (radiusPx: number, borderColor: string) => ({
    borderColor,
    borderRadius: radiusPx,
    borderWidth: 1,
    height: radiusPx * 2,
    left: cx - radiusPx,
    position: 'absolute' as const,
    top: cy - radiusPx,
    width: radiusPx * 2,
  })
  const glowId = `glow-${id}`
  const auraId = `aura-${id}`
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg height={height} width={width}>
        <Defs>
          <RadialGradient cx="50%" cy="48%" id={glowId} r="52%">
            <Stop offset="0" stopColor="#2CD97B" stopOpacity={0.26} />
            <Stop offset="0.45" stopColor="#0E4B35" stopOpacity={0.18} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient cx="50%" cy="50%" id={auraId} r="50%">
            <Stop offset="0" stopColor="#1B3A30" stopOpacity={0.28} />
            <Stop offset="1" stopColor={colors.bg} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={cx} cy={cy} fill={`url(#${glowId})`} r={R * 1.48} />
        <Ellipse cx={cx + R * 0.65} cy={cy - R * 0.58} fill={`url(#${auraId})`} rx={R * 0.55} ry={R * 0.34} />
        <Ellipse cx={cx - R * 0.72} cy={cy + R * 0.52} fill={`url(#${auraId})`} rx={R * 0.58} ry={R * 0.32} />
      </Svg>
      <Animated.View style={[ring(R * 1.06, 'rgba(255,255,255,0.045)'), outer]} />
      <Animated.View style={[ring(R * 0.76, 'rgba(97,238,129,0.11)'), inner]} />
      <View style={ring(R * 0.48, 'rgba(255,255,255,0.06)')} />
    </View>
  )
}

/** Soft bottom fade so every visual melts seamlessly into the obsidian background. */
export function VisualFade({ height = 84, width }: { height?: number; width: number }) {
  return (
    <Svg height={height} pointerEvents="none" style={{ bottom: 0, left: 0, position: 'absolute' }} width={width}>
      <Defs>
        <LinearGradient id="onboarding-visual-fade" x1="0" x2="0" y1="0" y2="1">
          <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
          <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Path d={`M0 0 H${width} V${height} H0 Z`} fill="url(#onboarding-visual-fade)" />
    </Svg>
  )
}

/**
 * Dual-layer metallic emerald + obsidian card sculpture inspired by stacked metal cards:
 * back brushed card tilted gently behind a luminous emerald-sheen front card.
 */
export function StackedEmeraldCard({
  backBadge,
  cardHeight,
  cardWidth,
  children,
  floatStyle,
  id,
  showChip = false,
}: {
  backBadge?: ReactNode
  cardHeight: number
  cardWidth: number
  children: ReactNode
  floatStyle?: ReturnType<typeof useAnimatedStyle>
  id: string
  showChip?: boolean
}) {
  const backGradId = `card-back-${id}`
  const frontGradId = `card-front-${id}`
  const chipGradId = `card-chip-${id}`
  const backW = Math.round(cardWidth * 0.9)
  const backH = Math.round(cardHeight * 0.88)

  return (
    <Animated.View style={[{ alignItems: 'center', justifyContent: 'center' }, floatStyle]}>
      {/* Back tilted brushed metallic card */}
      <View
        style={{
          borderColor: 'rgba(255,255,255,0.14)',
          borderRadius: 20,
          borderWidth: 1,
          height: backH,
          overflow: 'hidden',
          position: 'absolute',
          transform: [{ translateY: -22 }, { translateX: -4 }, { rotate: '-3.5deg' }],
          width: backW,
        }}
      >
        <Svg height={backH} style={StyleSheet.absoluteFill} width={backW}>
          <Defs>
            <LinearGradient id={backGradId} x1="0" x2="1" y1="0" y2="1">
              <Stop offset="0" stopColor="#0D261D" />
              <Stop offset="0.52" stopColor="#174433" />
              <Stop offset="1" stopColor="#08130F" />
            </LinearGradient>
            <LinearGradient id={chipGradId} x1="0" x2="1" y1="0" y2="1">
              <Stop offset="0" stopColor="#D8F7E5" stopOpacity={0.95} />
              <Stop offset="0.5" stopColor="#7AB89B" stopOpacity={0.8} />
              <Stop offset="1" stopColor="#EBFDF3" stopOpacity={0.95} />
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${backGradId})`} height={backH} width={backW} />
          {showChip ? (
            <>
              <Rect fill={`url(#${chipGradId})`} height={20} rx={4} width={28} x={22} y={24} />
              <Path
                d="M22 31 H50 M22 37 H50 M31 24 V44 M41 24 V44"
                stroke="#0F2A1F"
                strokeOpacity={0.55}
                strokeWidth={1}
              />
            </>
          ) : null}
        </Svg>
        {backBadge ? (
          <View style={{ position: 'absolute', right: 16, top: 14 }}>{backBadge}</View>
        ) : (
          <View style={{ opacity: 0.55, position: 'absolute', right: 18, top: 16 }}>
            <PulseMark color="#A7F3C0" size={20} />
          </View>
        )}
      </View>

      {/* Front brushed metallic emerald glass card */}
      <View
        style={{
          borderColor: 'rgba(186,255,212,0.28)',
          borderRadius: 22,
          borderWidth: 1,
          height: cardHeight,
          marginTop: 12,
          overflow: 'hidden',
          width: cardWidth,
        }}
      >
        <Svg height={cardHeight} style={StyleSheet.absoluteFill} width={cardWidth}>
          <Defs>
            <LinearGradient id={frontGradId} x1="0.05" x2="0.95" y1="0" y2="1">
              <Stop offset="0" stopColor="#071510" />
              <Stop offset="0.34" stopColor="#124734" />
              <Stop offset="0.54" stopColor="#359A6E" />
              <Stop offset="0.72" stopColor="#103628" />
              <Stop offset="1" stopColor="#070E0C" />
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${frontGradId})`} height={cardHeight} width={cardWidth} />
          {/* Top-edge metallic bevel highlight */}
          <Rect fill="rgba(255,255,255,0.28)" height={1.2} width={cardWidth} x={0} y={0} />
        </Svg>
        {children}
      </View>
    </Animated.View>
  )
}

// ---- 1. See it first: layered emerald metallic deck + live token safety chips ----

const orbitingTokens: readonly {
  delay: number
  label: SafetyLabel
  leftFrac: number
  symbol: string
  topFrac: number
}[] = [
  { delay: 0, label: 'Safe', leftFrac: 0.06, symbol: 'SOL', topFrac: 0.22 },
  { delay: 650, label: 'Risky', leftFrac: 0.64, symbol: 'JUP', topFrac: 0.16 },
  { delay: 1150, label: 'Danger', leftFrac: 0.6, symbol: 'MEME', topFrac: 0.72 },
]

function FloatingBadge({
  height,
  item,
  width,
}: {
  height: number
  item: (typeof orbitingTokens)[number]
} & VisualProps) {
  const bob = useLoop(3200, { delay: item.delay, reverse: true })
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(bob.value, [0, 1], [-5, 5]) }],
  }))
  return (
    <Animated.View
      style={[
        {
          alignItems: 'center',
          backgroundColor: 'rgba(13, 18, 16, 0.88)',
          borderColor: 'rgba(255,255,255,0.14)',
          borderRadius: radius.pill,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 7,
          left: Math.round(item.leftFrac * width),
          paddingLeft: 10,
          paddingRight: 6,
          paddingVertical: 5,
          position: 'absolute',
          top: Math.round(item.topFrac * height),
        },
        style,
      ]}
    >
      <Text style={[text.micro, { color: colors.text, fontFamily: fonts.bold, letterSpacing: 0.4 }]}>
        {item.symbol}
      </Text>
      <SafetyPill label={item.label} />
    </Animated.View>
  )
}

export function OrbitingSafetyBadges({ height, width }: VisualProps) {
  return (
    <>
      {orbitingTokens.map((item) => (
        <FloatingBadge height={height} item={item} key={item.symbol} width={width} />
      ))}
    </>
  )
}

export function CoinsVisual(props: VisualProps) {
  const { height, width } = props
  const bob = useLoop(3800, { reverse: true })
  const cardFloat = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(bob.value, [0, 1], [-5, 5]) }],
  }))
  const cardW = Math.min(300, Math.round(width * 0.76))
  const cardH = Math.round(cardW * 0.63)

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Backdrop {...props} id="coins" />
      <StackedEmeraldCard cardHeight={cardH} cardWidth={cardW} floatStyle={cardFloat} id="coins" showChip>
        <View style={{ flex: 1, justifyContent: 'space-between', padding: 18 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View
              style={{
                alignItems: 'center',
                backgroundColor: 'rgba(8,14,12,0.52)',
                borderColor: 'rgba(97,238,129,0.28)',
                borderRadius: radius.pill,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 6,
                paddingHorizontal: 9,
                paddingVertical: 4,
              }}
            >
              <View style={{ backgroundColor: colors.accent, borderRadius: 3, height: 6, width: 6 }} />
              <Text style={[text.micro, { color: colors.safeFg, fontFamily: fonts.bold, letterSpacing: 0.6 }]}>
                LIVE CHECK
              </Text>
            </View>
            <Text style={[text.micro, { color: 'rgba(255,255,255,0.6)', fontFamily: fonts.semibold }]}>COINGECKO</Text>
          </View>
          <View style={{ alignItems: 'center', justifyContent: 'center', marginVertical: 4 }}>
            <PulseMark color="#E8FFF0" size={50} />
          </View>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.caption, { color: 'rgba(255,255,255,0.72)', fontFamily: fonts.medium }]}>
              Solana Token Radar
            </Text>
            <Text style={[text.micro, { color: colors.accent, fontFamily: fonts.bold }]}>SAFE · 94/100</Text>
          </View>
        </View>
      </StackedEmeraldCard>
      {orbitingTokens.map((item) => (
        <FloatingBadge height={height} item={item} key={item.symbol} width={width} />
      ))}
    </View>
  )
}

// ---- 2. Exit first: stacked dark-emerald terminal card with TP/SL breakout curve ----

const POINTS = 42
const curve = (t: number) =>
  Math.min(0.92, Math.max(0.08, 0.28 + 0.52 * t + 0.06 * Math.sin(t * 10) - 0.04 * Math.sin(t * 5)))
const TP_AT = 0.8
const SL_AT = 0.2

export function ExitVisual(props: VisualProps) {
  const { height, width } = props
  const cardW = Math.min(308, Math.round(width * 0.78))
  const cardH = Math.round(cardW * 0.65)
  const chartPadX = 18
  const cw = cardW - chartPadX * 2
  const ch = cardH - 64
  const top = 34

  const line = useMemo(() => {
    const xs: number[] = []
    const ys: number[] = []
    const cum: number[] = [0]
    for (let i = 0; i < POINTS; i++) {
      const t = i / (POINTS - 1)
      xs.push(chartPadX + t * cw)
      ys.push(top + (1 - curve(t)) * ch)
      if (i > 0) cum.push(cum[i - 1]! + Math.hypot(xs[i]! - xs[i - 1]!, ys[i]! - ys[i - 1]!))
    }
    const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${ys[i]!.toFixed(1)}`).join(' ')
    const areaD = `${d} L${xs[POINTS - 1]!.toFixed(1)} ${(top + ch).toFixed(1)} L${xs[0]!.toFixed(1)} ${(top + ch).toFixed(1)} Z`
    return { areaD, cum, d, length: cum[POINTS - 1]!, xs, ys }
  }, [ch, cw])

  const bob = useLoop(3800, { reverse: true })
  const cardFloat = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(bob.value, [0, 1], [-4, 4]) }],
  }))
  const p = useLoop(5600)
  const draw = useDerivedValue(() => Math.min(1, p.value / 0.72))
  const group = useAnimatedStyle(() => ({ opacity: interpolate(p.value, [0, 0.05, 0.92, 1], [0, 1, 1, 0]) }))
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
      opacity: 0.4 * (1 - pulse),
      r: 5 + 12 * pulse,
    }
  })
  const hit = useAnimatedStyle(() => ({
    opacity: interpolate(draw.value, [0.88, 1], [0, 1], 'clamp'),
    transform: [{ scale: interpolate(draw.value, [0.88, 1], [0.92, 1], 'clamp') }],
  }))

  const tpY = top + (1 - TP_AT) * ch
  const slY = top + (1 - SL_AT) * ch

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Backdrop {...props} id="exit" />
      <StackedEmeraldCard cardHeight={cardH} cardWidth={cardW} floatStyle={cardFloat} id="exit">
        <View style={{ backgroundColor: 'rgba(8,10,9,0.52)', flex: 1 }}>
          <Svg height={cardH} width={cardW}>
            <Defs>
              <LinearGradient id="exit-area-grad" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={colors.accent} stopOpacity={0.28} />
                <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path
              d={`M${chartPadX} ${tpY} H${chartPadX + cw}`}
              stroke={colors.accent}
              strokeDasharray="4 5"
              strokeOpacity={0.65}
              strokeWidth={1.3}
            />
            <Path
              d={`M${chartPadX} ${slY} H${chartPadX + cw}`}
              stroke={colors.down}
              strokeDasharray="4 5"
              strokeOpacity={0.55}
              strokeWidth={1.3}
            />
            <Path d={line.areaD} fill="url(#exit-area-grad)" />
          </Svg>
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, group]}>
            <Svg height={cardH} width={cardW}>
              <AnimatedPath
                animatedProps={pathProps}
                d={line.d}
                fill="none"
                stroke={colors.accent}
                strokeDasharray={`${line.length} ${line.length}`}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={3}
              />
              <AnimatedCircle animatedProps={haloProps} fill={colors.accent} />
              <AnimatedCircle animatedProps={dotProps} fill="#F5FFF8" r={4.5} />
            </Svg>
          </Animated.View>
          <Text
            style={[
              text.micro,
              { color: colors.accent, fontFamily: fonts.bold, left: chartPadX, position: 'absolute', top: tpY - 17 },
            ]}
          >
            TAKE PROFIT +50%
          </Text>
          <Text
            style={[
              text.micro,
              {
                color: colors.dangerFg,
                fontFamily: fonts.semibold,
                left: chartPadX,
                position: 'absolute',
                top: slY + 5,
              },
            ]}
          >
            STOP LOSS −20%
          </Text>
        </View>
      </StackedEmeraldCard>

      {/* Luminous execution pill floating above top-right corner */}
      <Animated.View
        style={[
          {
            alignItems: 'center',
            backgroundColor: 'rgba(13, 32, 22, 0.92)',
            borderColor: 'rgba(97,238,129,0.55)',
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 13,
            paddingVertical: 7,
            position: 'absolute',
            right: Math.max(18, (width - cardW) / 2 - 8),
            top: Math.max(24, height / 2 - cardH / 2 - 4),
          },
          hit,
        ]}
      >
        <View style={{ backgroundColor: colors.accent, borderRadius: 3.5, height: 7, width: 7 }} />
        <Text style={[text.label, { color: colors.safeFg }]}>Sold · +50% hit</Text>
      </Animated.View>
    </View>
  )
}

// ---- 3. Call the next candle: brushed emerald chart card + crisp candlesticks + timeframe pills ----

const candles: readonly (readonly [number, number, number, number])[] = [
  [0.32, 0.44, 0.49, 0.28],
  [0.44, 0.39, 0.49, 0.34],
  [0.39, 0.54, 0.58, 0.36],
  [0.54, 0.49, 0.59, 0.44],
  [0.49, 0.65, 0.7, 0.46],
  [0.65, 0.6, 0.72, 0.55],
  [0.6, 0.75, 0.8, 0.57],
]
const CANDLE_W = 14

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
    const wave = Math.sin(p.value * Math.PI * 2 - index * 0.55)
    return {
      opacity: 0.78 + 0.22 * Math.max(0, wave),
      transform: [{ scaleY: 0.94 + 0.06 * Math.max(0, wave) }],
    }
  })
  const color = up ? colors.up : colors.down
  return (
    <Animated.View style={[{ height: y(l) - y(h), left, position: 'absolute', top: y(h), width: CANDLE_W }, style]}>
      <View style={{ alignSelf: 'center', backgroundColor: color, height: '100%', width: 2 }} />
      <View
        style={{
          backgroundColor: color,
          borderRadius: 3,
          height: Math.max(5, Math.abs(y(c) - y(o))),
          position: 'absolute',
          top: Math.min(y(c), y(o)) - y(h),
          width: CANDLE_W,
        }}
      />
    </Animated.View>
  )
}

export function CandlesVisual(props: VisualProps) {
  const { height, width } = props
  const bob = useLoop(3800, { reverse: true })
  const cardFloat = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(bob.value, [0, 1], [-4, 4]) }],
  }))
  const cardW = Math.min(308, Math.round(width * 0.78))
  const cardH = Math.round(cardW * 0.64)
  const padX = 20
  const ch = cardH - 54
  const top = 30
  const slots = candles.length + 1
  const gap = (cardW - padX * 2 - CANDLE_W * slots) / (slots - 1)
  const step = CANDLE_W + gap

  const p = useLoop(3600)
  const q = useLoop(1500, { reverse: true })
  const lastClose = candles[candles.length - 1]![1]
  const ghostLeft = padX + candles.length * step
  const y = (v: number) => {
    'worklet'
    return top + (1 - v) * ch
  }
  const ghost = useAnimatedStyle(() => {
    const close = interpolate(q.value, [0, 1], [0.89, 0.56])
    const a = y(Math.max(close, lastClose))
    const b = y(Math.min(close, lastClose))
    return {
      borderColor: interpolateColor(q.value, [0, 1], [colors.up, colors.down]),
      height: Math.max(8, b - a),
      opacity: interpolate(q.value, [0, 0.5, 1], [0.8, 1, 0.8]),
      top: a,
    }
  })
  const mark = useAnimatedStyle(() => ({
    opacity: interpolate(q.value, [0, 0.5, 1], [0.65, 1, 0.65]),
  }))

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Backdrop {...props} id="candles" />
      <StackedEmeraldCard cardHeight={cardH} cardWidth={cardW} floatStyle={cardFloat} id="candles">
        <View style={{ backgroundColor: 'rgba(8,10,9,0.56)', flex: 1 }}>
          {/* Subtle gridlines */}
          {[0.3, 0.6].map((frac) => (
            <View
              key={frac}
              style={{
                backgroundColor: 'rgba(255,255,255,0.05)',
                height: 1,
                left: 16,
                position: 'absolute',
                right: 16,
                top: Math.round(cardH * frac),
              }}
            />
          ))}
          {candles.map((_, i) => (
            <CandleView ch={ch} index={i} key={i} left={padX + i * step} p={p} top={top} />
          ))}
          <Animated.View
            style={[
              {
                backgroundColor: 'rgba(97,238,129,0.12)',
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
                fontFamily: fonts.bold,
                fontSize: 16,
                left: ghostLeft + 3,
                position: 'absolute',
                top: 10,
              },
              mark,
            ]}
          >
            ?
          </Animated.Text>
        </View>
      </StackedEmeraldCard>

      {/* Timeframe selector pills floating neatly beneath the card stack */}
      <View
        style={{
          flexDirection: 'row',
          gap: 8,
          justifyContent: 'center',
          marginTop: 18,
        }}
      >
        {['1 min', '5 min', '10 min'].map((label, idx) => {
          const active = idx === 1
          return (
            <View
              key={label}
              style={{
                backgroundColor: active ? 'rgba(97,238,129,0.16)' : 'rgba(22, 24, 28, 0.9)',
                borderColor: active ? 'rgba(97,238,129,0.45)' : 'rgba(255,255,255,0.12)',
                borderRadius: radius.pill,
                borderWidth: 1,
                paddingHorizontal: 14,
                paddingVertical: 6,
              }}
            >
              <Text style={[text.label, { color: active ? colors.safeFg : colors.textMuted }]}>{label}</Text>
            </View>
          )
        })}
      </View>
    </View>
  )
}

// ---- 4. Your keys, your control: hardware vault card stack + glowing key shield + ripples ----

function Ripple({ cx, cy, delay, size }: { cx: number; cy: number; delay: number; size: number }) {
  const t = useLoop(3600, { delay })
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(t.value, [0, 0.18, 1], [0, 0.36, 0]),
    transform: [{ scale: interpolate(t.value, [0, 1], [0.6, 1.55]) }],
  }))
  return (
    <Animated.View
      style={[
        {
          borderColor: colors.accent,
          borderRadius: size / 2,
          borderWidth: 1.4,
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

export function KeysVisual(props: VisualProps) {
  const { height, width } = props
  const bob = useLoop(3600, { reverse: true })
  const cardFloat = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(bob.value, [0, 1], [-5, 5]) }],
  }))
  const cx = width / 2
  const cy = height / 2
  const cardW = Math.min(300, Math.round(width * 0.76))
  const cardH = Math.round(cardW * 0.63)

  return (
    <View style={{ alignItems: 'center', height, justifyContent: 'center', width }}>
      <Backdrop {...props} id="keys" />
      {[0, 1200, 2400].map((delay) => (
        <Ripple cx={cx} cy={cy + 8} delay={delay} key={delay} size={172} />
      ))}
      <StackedEmeraldCard cardHeight={cardH} cardWidth={cardW} floatStyle={cardFloat} id="keys" showChip>
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center', padding: 18 }}>
          <View style={{ alignItems: 'center', justifyContent: 'center' }}>
            <Svg height={96} viewBox="0 0 120 140" width={82}>
              <Path
                d="M60 6 L110 24 V66 C110 100 88 124 60 134 C32 124 10 100 10 66 V24 Z"
                fill="rgba(7, 15, 11, 0.72)"
                stroke={colors.accent}
                strokeLinejoin="round"
                strokeOpacity={0.92}
                strokeWidth={3.2}
              />
              <Path
                d="M60 18 L100 32 V66 C100 94 82 114 60 123 C38 114 20 94 20 66 V32 Z"
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={1.4}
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
              <KeyRound color="#B9FAD0" size={32} strokeWidth={1.8} />
            </View>
          </View>
          <Text
            style={[
              text.micro,
              {
                bottom: 12,
                color: 'rgba(232,255,240,0.72)',
                fontFamily: fonts.bold,
                letterSpacing: 1.1,
                position: 'absolute',
              },
            ]}
          >
            NON-CUSTODIAL · 0% FEE
          </Text>
        </View>
      </StackedEmeraldCard>
    </View>
  )
}
