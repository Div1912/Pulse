import { useCallback, useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg'

import type { PredictCandles, PredictDirection } from '@/shared/api/types'
import { formatUsdPrice } from '@/shared/format'
import { colors, tabular, text } from '@/shared/tokens'
import { useScrub } from '@/shared/ui/use-scrub'

const AXIS_W = 66
const PAD_Y = 10

type Props = {
  candles: PredictCandles['candles']
  height?: number
  /** Start of the next candle (server time, ms): the dashed slot on the right. */
  nextOpenMs: number
  /** The signed-in user's call for that next candle. */
  myCall: PredictDirection | null
  tf: number
}

/** Candlestick chart on a real time axis: gaps are minutes without trades, the right edge is the candle you call. */
export function CandleChart({ candles, height = 230, myCall, nextOpenMs, tf }: Props) {
  const [width, setWidth] = useState(0)
  const slotSec = tf * 60
  const nextSec = Math.round(nextOpenMs / 1000)
  const first = candles[0]?.[0]
  const plotWidth = width > AXIS_W ? width - AXIS_W : 0
  const pickAt = useCallback(
    (x: number) => {
      if (first === undefined || plotWidth <= 0 || candles.length === 0) return null
      const slots = Math.max(2, Math.round((nextSec - first) / slotSec) + 1)
      const slotW = plotWidth / slots
      let best = 0
      let gap = Infinity
      candles.forEach((c, i) => {
        const d = Math.abs(((c[0] - first) / slotSec) * slotW + slotW / 2 - x)
        if (d < gap) {
          gap = d
          best = i
        }
      })
      return best
    },
    [candles, first, nextSec, plotWidth, slotSec],
  )
  const { handlers, index } = useScrub(plotWidth, candles.length, pickAt)
  const pick = index !== null ? candles[index] : undefined

  let body = null
  if (width > 0 && first !== undefined && candles.length > 0) {
    const slots = Math.max(2, Math.round((nextSec - first) / slotSec) + 1)
    const plotW = width - AXIS_W
    const slotW = plotW / slots
    const bodyW = Math.max(2, slotW * 0.6)
    const lows = candles.map((c) => c[3])
    const highs = candles.map((c) => c[2])
    const min = Math.min(...lows)
    const max = Math.max(...highs)
    const span = max - min || max * 0.01 || 1
    const lo = min - span * 0.08
    const hi = max + span * 0.08
    const y = (v: number) => PAD_Y + (1 - (v - lo) / (hi - lo)) * (height - PAD_Y * 2)
    const xMid = (ts: number) => ((ts - first) / slotSec) * slotW + slotW / 2

    const last = candles[candles.length - 1]!
    const lastUp = last[4] >= last[1]
    const forming = last[0] === nextSec - slotSec
    const nextX = ((nextSec - first) / slotSec) * slotW
    const levels = [hi - (hi - lo) * 0.1, (hi + lo) / 2, lo + (hi - lo) * 0.1]
    const callColor = myCall === 'up' ? colors.up : colors.down

    const pickX = pick ? xMid(pick[0]) : 0
    body = (
      <Svg height={height} width={width}>
        {levels.map((v) => (
          <G key={v}>
            <Line stroke={colors.hairline} strokeWidth={1} x1={0} x2={plotW} y1={y(v)} y2={y(v)} />
            <SvgText fill={colors.textFaint} fontSize={10} x={plotW + 6} y={y(v) + 3}>
              {formatUsdPrice(String(v))}
            </SvgText>
          </G>
        ))}

        {forming ? (
          <Rect
            fill={colors.accent}
            fillOpacity={0.08}
            height={height - PAD_Y}
            rx={4}
            width={slotW}
            x={xMid(last[0]) - slotW / 2}
            y={PAD_Y / 2}
          />
        ) : null}

        <Rect
          fill={myCall ? callColor : 'transparent'}
          fillOpacity={0.1}
          height={height - PAD_Y}
          rx={4}
          stroke={myCall ? callColor : colors.textFaint}
          strokeDasharray="4 4"
          strokeWidth={1}
          width={slotW}
          x={nextX}
          y={PAD_Y / 2}
        />
        {myCall ? (
          <SvgText
            fill={callColor}
            fontSize={14}
            fontWeight="700"
            textAnchor="middle"
            x={nextX + slotW / 2}
            y={height / 2}
          >
            {myCall === 'up' ? '▲' : '▼'}
          </SvgText>
        ) : null}

        {candles.map((c) => {
          const up = c[4] >= c[1]
          const color = up ? colors.up : colors.down
          const x = xMid(c[0])
          const top = y(Math.max(c[1], c[4]))
          const bottom = y(Math.min(c[1], c[4]))
          return (
            <G key={c[0]}>
              <Line stroke={color} strokeWidth={1.5} x1={x} x2={x} y1={y(c[2])} y2={y(c[3])} />
              <Rect fill={color} height={Math.max(1.5, bottom - top)} width={bodyW} x={x - bodyW / 2} y={top} />
            </G>
          )
        })}

        {pick ? <Line stroke={colors.textFaint} strokeWidth={1} x1={pickX} x2={pickX} y1={0} y2={height} /> : null}
        <Line
          stroke={lastUp ? colors.up : colors.down}
          strokeDasharray="3 3"
          strokeWidth={1}
          x1={0}
          x2={plotW}
          y1={y(last[4])}
          y2={y(last[4])}
        />
        <Rect
          fill={lastUp ? colors.up : colors.down}
          height={16}
          rx={4}
          width={AXIS_W - 6}
          x={plotW + 3}
          y={y(last[4]) - 8}
        />
        <SvgText fill={colors.bg} fontSize={10} fontWeight="700" x={plotW + 7} y={y(last[4]) + 3.5}>
          {formatUsdPrice(String(last[4]))}
        </SvgText>
      </Svg>
    )
  }

  return (
    <View {...handlers} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
      {body}
      {pick ? (
        <View pointerEvents="none" style={{ left: 0, position: 'absolute', top: 0 }}>
          <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
            {`${new Date(pick[0] * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}  O ${formatUsdPrice(String(pick[1]))}  H ${formatUsdPrice(String(pick[2]))}  L ${formatUsdPrice(String(pick[3]))}  C ${formatUsdPrice(String(pick[4]))}`}
          </Text>
        </View>
      ) : null}
    </View>
  )
}

function startPulse(value: SharedValue<number>) {
  value.value = withRepeat(withTiming(0.25, { duration: 700 }), -1, true)
}

/** "● Live · updated 4 s ago": the age comes from the last successful read, so a stalled feed is visible. */
export function LiveStatus({ updatedAt }: { updatedAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  const opacity = useSharedValue(1)
  const dot = useAnimatedStyle(() => ({ opacity: opacity.value }))

  useEffect(() => {
    startPulse(opacity)
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [opacity])

  const age = Math.max(0, Math.round((now - updatedAt) / 1000))
  const stale = age > 30
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
      <Animated.View
        style={[{ backgroundColor: stale ? colors.riskyFg : colors.accent, borderRadius: 4, height: 8, width: 8 }, dot]}
      />
      <Text style={[text.micro, tabular, { color: stale ? colors.riskyFg : colors.textMuted }]}>
        {stale ? `Delayed · updated ${age}s ago` : `Live · updated ${age}s ago`}
      </Text>
    </View>
  )
}
