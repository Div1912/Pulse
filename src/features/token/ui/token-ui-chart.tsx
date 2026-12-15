import * as Haptics from 'expo-haptics'
import { useMemo, useState } from 'react'
import { Pressable, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native'
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg'

import type { ChartRange } from '@/shared/api/types'
import { formatUsdPrice } from '@/shared/format'
import { computeEMA, computeSMA, computeVWAP, type OhlcvCandle } from '@/shared/indicators'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { glass, GlassSurface } from '@/shared/ui/glass'
import { LineChart } from '@/shared/ui/line-chart'
import { AppPressable } from '@/shared/ui/pressable'

export const RANGES: { id: ChartRange; label: string }[] = [
  { id: '1h', label: '1h' },
  { id: '4h', label: '4h' },
  { id: '1d', label: '1D' },
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
]

export interface ChartLevelLine {
  color: string
  id: string
  label: string
  priceUsd: number
}

const CHART_HEIGHT = 212
const PAD_TOP = 12
const PAD_BOTTOM = 28
const VOL_HEIGHT = 26

function buildOverlayPath(
  series: (number | null)[],
  xAt: (i: number) => number,
  yAt: (price: number) => number,
): string {
  let d = ''
  let open = false
  for (let i = 0; i < series.length; i++) {
    const v = series[i]
    if (v === null || !Number.isFinite(v)) {
      open = false
      continue
    }
    const cmd = open ? 'L' : 'M'
    d += `${cmd}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)} `
    open = true
  }
  return d.trim()
}

export function TokenChart({
  candles = [],
  closes,
  color,
  empty,
  levels = [],
  onRange,
  onSetAlertAtPrice,
  range,
  times,
}: {
  candles?: OhlcvCandle[]
  closes: number[]
  color: string
  empty: string | null
  levels?: ChartLevelLine[]
  onRange: (range: ChartRange) => void
  onSetAlertAtPrice?: (priceUsd: number) => void
  range: ChartRange
  /** Unix seconds for each close, so touching the chart can show the time. */
  times?: number[]
}) {
  const [mode, setMode] = useState<'candles' | 'line'>('candles')
  const [showMA, setShowMA] = useState(false)
  const [showEMA, setShowEMA] = useState(false)
  const [showVWAP, setShowVWAP] = useState(false)
  const [width, setWidth] = useState(320)

  const visibleCandles = useMemo(() => candles.slice(-60), [candles])

  const metrics = useMemo(() => {
    if (visibleCandles.length < 2) return null
    let min = Number.POSITIVE_INFINITY
    let max = Number.NEGATIVE_INFINITY
    let maxVol = 0
    for (const [, , h, l, , v] of visibleCandles) {
      if (l < min) min = l
      if (h > max) max = h
      if (v > maxVol) maxVol = v
    }
    // Include level lines within ±40% of visible range so entry/TP/SL/alerts stay cleanly framed.
    const rawSpan = Math.max(max - min, max * 0.005)
    for (const lv of levels) {
      if (lv.priceUsd > 0 && lv.priceUsd >= min - rawSpan * 0.6 && lv.priceUsd <= max + rawSpan * 0.6) {
        if (lv.priceUsd < min) min = lv.priceUsd
        if (lv.priceUsd > max) max = lv.priceUsd
      }
    }
    const pad = Math.max((max - min) * 0.08, max * 0.002)
    min = Math.max(0, min - pad)
    max = max + pad

    const cCloses = visibleCandles.map((c) => c[4])
    const ma = showMA ? computeSMA(cCloses, Math.min(20, Math.max(5, Math.floor(cCloses.length / 3)))) : null
    const ema = showEMA ? computeEMA(cCloses, Math.min(9, Math.max(3, Math.floor(cCloses.length / 5)))) : null
    const vwap = showVWAP ? computeVWAP(visibleCandles) : null

    return { ema, ma, max, maxVol, min, vwap }
  }, [levels, showEMA, showMA, showVWAP, visibleCandles])

  const plotBottom = CHART_HEIGHT - PAD_BOTTOM
  const plotHeight = plotBottom - PAD_TOP
  const rightAxisWidth = 54
  const plotWidth = Math.max(120, width - rightAxisWidth)

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.floor(e.nativeEvent.layout.width)
    if (w > 40 && w !== width) setWidth(w)
  }

  function handleLongPress(e: GestureResponderEvent) {
    if (!onSetAlertAtPrice || !metrics) return
    const y = e.nativeEvent.locationY
    const clamped = Math.min(plotBottom, Math.max(PAD_TOP, y))
    const ratio = 1 - (clamped - PAD_TOP) / plotHeight
    const price = metrics.min + ratio * (metrics.max - metrics.min)
    if (Number.isFinite(price) && price > 0) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      onSetAlertAtPrice(price)
    }
  }

  const canRenderCandles = mode === 'candles' && visibleCandles.length >= 2 && metrics !== null

  return (
    <GlassSurface radius={24} style={{ gap: 10, padding: 14 }}>
      {/* Chart Mode + Indicator Toggles */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
        <View
          style={{
            backgroundColor: 'rgba(255,255,255,0.04)',
            borderColor: glass.edgeSubtle,
            borderRadius: 10,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 2,
          }}
        >
          {(['candles', 'line'] as const).map((m) => {
            const active = mode === m
            return (
              <AppPressable
                key={m}
                onPress={() => setMode(m)}
                style={{
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'transparent',
                  borderRadius: 8,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                }}
              >
                <Text
                  style={[
                    text.micro,
                    {
                      color: active ? colors.text : colors.textMuted,
                      fontFamily: active ? fonts.semibold : fonts.medium,
                    },
                  ]}
                >
                  {m === 'candles' ? 'Candles' : 'Line'}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        {mode === 'candles' ? (
          <View style={{ flexDirection: 'row', gap: 5 }}>
            {(
              [
                { active: showMA, color: '#F59E0B', label: 'MA', toggle: () => setShowMA((v) => !v) },
                { active: showEMA, color: '#38BDF8', label: 'EMA', toggle: () => setShowEMA((v) => !v) },
                { active: showVWAP, color: '#C084FC', label: 'VWAP', toggle: () => setShowVWAP((v) => !v) },
              ] as const
            ).map((ind) => (
              <AppPressable
                key={ind.label}
                onPress={ind.toggle}
                style={{
                  backgroundColor: ind.active ? `${ind.color}22` : 'rgba(255,255,255,0.04)',
                  borderColor: ind.active ? `${ind.color}66` : glass.edgeSubtle,
                  borderRadius: 8,
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                }}
              >
                <Text
                  style={[
                    text.micro,
                    { color: ind.active ? ind.color : colors.textFaint, fontFamily: fonts.semibold, fontSize: 11 },
                  ]}
                >
                  {ind.label}
                </Text>
              </AppPressable>
            ))}
          </View>
        ) : null}
      </View>

      {/* Chart Canvas */}
      <View onLayout={onLayout} style={{ height: CHART_HEIGHT, justifyContent: 'center' }}>
        {empty ? (
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>{empty}</Text>
        ) : canRenderCandles ? (
          <Pressable delayLongPress={320} onLongPress={handleLongPress} style={{ flex: 1 }}>
            <Svg height={CHART_HEIGHT} width={width}>
              {(() => {
                const { ema, ma, max, maxVol, min, vwap } = metrics
                const span = Math.max(max - min, 1e-12)
                const yAt = (p: number) => PAD_TOP + (1 - (p - min) / span) * plotHeight
                const step = plotWidth / visibleCandles.length
                const bodyW = Math.max(2, Math.min(7, step * 0.65))
                const xAt = (i: number) => step * i + step / 2

                const gridPrices = [max, (max + min) / 2, min]
                const visibleLevels = levels.filter((lv) => lv.priceUsd >= min && lv.priceUsd <= max)

                return (
                  <>
                    {/* Subtle horizontal price grid + right axis labels */}
                    {gridPrices.map((gp, idx) => {
                      const gy = yAt(gp)
                      return (
                        <G key={`grid-${idx}`}>
                          <Line
                            stroke="rgba(255,255,255,0.06)"
                            strokeDasharray="3,3"
                            strokeWidth={1}
                            x1={0}
                            x2={plotWidth}
                            y1={gy}
                            y2={gy}
                          />
                          <SvgText fill={colors.textFaint} fontSize={9} textAnchor="end" x={width - 2} y={gy + 3}>
                            {formatUsdPrice(String(gp)).replace('$', '')}
                          </SvgText>
                        </G>
                      )
                    })}

                    {/* Volume bars along bottom */}
                    {maxVol > 0
                      ? visibleCandles.map((c, i) => {
                          const up = c[4] >= c[1]
                          const vh = Math.max(1, (c[5] / maxVol) * VOL_HEIGHT)
                          return (
                            <Rect
                              fill={up ? 'rgba(97,238,129,0.18)' : 'rgba(248,98,116,0.18)'}
                              height={vh}
                              key={`vol-${c[0]}-${i}`}
                              width={bodyW}
                              x={xAt(i) - bodyW / 2}
                              y={CHART_HEIGHT - 2 - vh}
                            />
                          )
                        })
                      : null}

                    {/* Candlesticks (wick + body) */}
                    {visibleCandles.map((c, i) => {
                      const [, o, h, l, cl] = c
                      const up = cl >= o
                      const col = up ? colors.up : colors.down
                      const cx = xAt(i)
                      const yo = yAt(o)
                      const yc = yAt(cl)
                      const top = Math.min(yo, yc)
                      const bh = Math.max(1.5, Math.abs(yc - yo))
                      return (
                        <G key={`c-${c[0]}-${i}`}>
                          <Line stroke={col} strokeWidth={1.1} x1={cx} x2={cx} y1={yAt(h)} y2={yAt(l)} />
                          <Rect fill={col} height={bh} rx={1} width={bodyW} x={cx - bodyW / 2} y={top} />
                        </G>
                      )
                    })}

                    {/* Indicator overlays */}
                    {ma ? (
                      <Path d={buildOverlayPath(ma, xAt, yAt)} fill="none" stroke="#F59E0B" strokeWidth={1.4} />
                    ) : null}
                    {ema ? (
                      <Path d={buildOverlayPath(ema, xAt, yAt)} fill="none" stroke="#38BDF8" strokeWidth={1.4} />
                    ) : null}
                    {vwap ? (
                      <Path
                        d={buildOverlayPath(vwap, xAt, yAt)}
                        fill="none"
                        stroke="#C084FC"
                        strokeDasharray="4,2"
                        strokeWidth={1.4}
                      />
                    ) : null}

                    {/* Horizontal Entry / TP / SL / Alert level lines */}
                    {visibleLevels.map((lv) => {
                      const ly = yAt(lv.priceUsd)
                      return (
                        <G key={lv.id}>
                          <Line
                            stroke={lv.color}
                            strokeDasharray="4,3"
                            strokeWidth={1.2}
                            x1={0}
                            x2={plotWidth}
                            y1={ly}
                            y2={ly}
                          />
                          <Rect fill={lv.color} height={14} rx={4} width={48} x={plotWidth + 4} y={ly - 7} />
                          <SvgText
                            fill="#0B0D0E"
                            fontSize={8.5}
                            fontWeight="700"
                            textAnchor="middle"
                            x={plotWidth + 28}
                            y={ly + 3}
                          >
                            {lv.label}
                          </SvgText>
                        </G>
                      )
                    })}
                  </>
                )
              })()}
            </Svg>
          </Pressable>
        ) : (
          <LineChart color={color} times={times} values={closes} />
        )}
      </View>

      {mode === 'candles' && onSetAlertAtPrice && !empty ? (
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Long-press chart at any level to set an alert</Text>
          {levels.length > 0 ? (
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{levels.length} level(s)</Text>
          ) : null}
        </View>
      ) : null}

      {/* Timeframe selector */}
      <View
        style={{
          backgroundColor: 'rgba(255,255,255,0.04)',
          borderColor: glass.edgeSubtle,
          borderRadius: radius.pill,
          borderWidth: 1,
          flexDirection: 'row',
          padding: 3,
        }}
      >
        {RANGES.map((item) => {
          const active = item.id === range
          return (
            <AppPressable
              accessibilityState={{ selected: active }}
              key={item.id}
              onPress={() => onRange(item.id)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? colors.accent : 'transparent',
                borderRadius: radius.pill,
                height: 32,
                justifyContent: 'center',
                overflow: 'hidden',
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text style={[text.label, { color: active ? colors.accentInk : colors.textMuted }]}>{item.label}</Text>
            </AppPressable>
          )
        })}
      </View>
    </GlassSurface>
  )
}
