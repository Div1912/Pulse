import * as Haptics from 'expo-haptics'
import { Bell, Minus, Plus, RotateCcw } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Text, View, type LayoutChangeEvent } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg'

import type { ChartRange } from '@/shared/api/types'
import { formatUsdPrice } from '@/shared/format'
import { computeEMA, computeSMA, computeVWAP, type OhlcvCandle } from '@/shared/indicators'
import { colors, fonts, tabular, text } from '@/shared/tokens'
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

const CHART_HEIGHT = 228
const PAD_TOP = 14
const PAD_BOTTOM = 28
const VOL_HEIGHT = 28
const MIN_VISIBLE = 12
const DEFAULT_VISIBLE = 48

function fmtShortPrice(p: number): string {
  if (!Number.isFinite(p) || p <= 0) return '—'
  if (p >= 1000) return p.toFixed(1)
  if (p >= 1) return p.toFixed(2)
  return formatUsdPrice(String(p)).replace('$', '')
}

function fmtCandleTime(sec: number): string {
  const d = new Date(sec * 1000)
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })}`
}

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

  // Interactive viewport state: how many candles are visible (`count`) and how many candles back from latest (`offset`).
  const total = candles.length
  const [view, setView] = useState<{
    anchorCount: number
    anchorOffset: number
    count: number
    offset: number
    rangeKey: string
  }>({
    anchorCount: DEFAULT_VISIBLE,
    anchorOffset: 0,
    count: DEFAULT_VISIBLE,
    offset: 0,
    rangeKey: range,
  })
  const [inspectIdx, setInspectIdx] = useState<number | null>(null)
  const [inspectPrice, setInspectPrice] = useState<number | null>(null)

  // Reset viewport cleanly when user switches timeframe (`range`).
  if (view.rangeKey !== range) {
    setView({
      anchorCount: DEFAULT_VISIBLE,
      anchorOffset: 0,
      count: DEFAULT_VISIBLE,
      offset: 0,
      rangeKey: range,
    })
    if (inspectIdx !== null) setInspectIdx(null)
    if (inspectPrice !== null) setInspectPrice(null)
  }

  const maxVisible = Math.max(MIN_VISIBLE, Math.min(total || DEFAULT_VISIBLE, 180))
  const clampedCount = total > 0 ? Math.min(total, Math.max(Math.min(MIN_VISIBLE, total), view.count)) : DEFAULT_VISIBLE
  const maxOffset = Math.max(0, total - clampedCount)
  const clampedOffset = Math.min(maxOffset, Math.max(0, view.offset))
  const startIdx = Math.max(0, total - clampedCount - clampedOffset)
  const endIdx = Math.max(startIdx, total - clampedOffset)

  const visibleCandles = useMemo(() => candles.slice(startIdx, endIdx), [candles, endIdx, startIdx])

  // Compute indicators on the full candle history first, then slice to the visible viewport so lines never jump while panning!
  const fullIndicators = useMemo(() => {
    if (candles.length < 2) return { ema: null, ma: null, vwap: null }
    const allCloses = candles.map((c) => c[4])
    return {
      ema: showEMA ? computeEMA(allCloses, Math.min(9, Math.max(3, Math.floor(allCloses.length / 6)))) : null,
      ma: showMA ? computeSMA(allCloses, Math.min(20, Math.max(5, Math.floor(allCloses.length / 4)))) : null,
      vwap: showVWAP ? computeVWAP(candles) : null,
    }
  }, [candles, showEMA, showMA, showVWAP])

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
    const rawSpan = Math.max(max - min, max * 0.004)
    for (const lv of levels) {
      if (lv.priceUsd > 0 && lv.priceUsd >= min - rawSpan * 0.6 && lv.priceUsd <= max + rawSpan * 0.6) {
        if (lv.priceUsd < min) min = lv.priceUsd
        if (lv.priceUsd > max) max = lv.priceUsd
      }
    }
    const pad = Math.max((max - min) * 0.1, max * 0.0015)
    min = Math.max(0, min - pad)
    max = max + pad

    return {
      ema: fullIndicators.ema ? fullIndicators.ema.slice(startIdx, endIdx) : null,
      ma: fullIndicators.ma ? fullIndicators.ma.slice(startIdx, endIdx) : null,
      max,
      maxVol,
      min,
      vwap: fullIndicators.vwap ? fullIndicators.vwap.slice(startIdx, endIdx) : null,
    }
  }, [endIdx, fullIndicators.ema, fullIndicators.ma, fullIndicators.vwap, levels, startIdx, visibleCandles])

  const plotBottom = CHART_HEIGHT - PAD_BOTTOM
  const plotHeight = plotBottom - PAD_TOP
  const rightAxisWidth = 56
  const plotWidth = Math.max(120, width - rightAxisWidth)

  function onLayout(e: LayoutChangeEvent) {
    const w = Math.floor(e.nativeEvent.layout.width)
    if (w > 40 && w !== width) setWidth(w)
  }

  function updateInspectAt(x: number, y: number) {
    if (!metrics || visibleCandles.length < 2) return
    const clampedX = Math.max(0, Math.min(plotWidth - 1, x))
    const idx = Math.min(
      visibleCandles.length - 1,
      Math.max(0, Math.floor((clampedX / plotWidth) * visibleCandles.length)),
    )
    const clampedY = Math.min(plotBottom, Math.max(PAD_TOP, y))
    const ratio = 1 - (clampedY - PAD_TOP) / plotHeight
    const price = metrics.min + ratio * (metrics.max - metrics.min)
    setInspectIdx(idx)
    if (Number.isFinite(price) && price > 0) setInspectPrice(price)
  }

  function zoomBy(factor: number) {
    if (total < 2) return
    setView((prev) => {
      const nextCount = Math.round(Math.min(maxVisible, Math.max(Math.min(MIN_VISIBLE, total), prev.count * factor)))
      const nextMaxOff = Math.max(0, total - nextCount)
      return { ...prev, count: nextCount, offset: Math.min(prev.offset, nextMaxOff) }
    })
  }

  function resetZoom() {
    const base = Math.min(DEFAULT_VISIBLE, Math.max(MIN_VISIBLE, total))
    setView({ anchorCount: base, anchorOffset: 0, count: base, offset: 0, rangeKey: range })
    setInspectIdx(null)
    setInspectPrice(null)
  }

  // Native gestures: 2-finger pinch zooms candles in/out, 1-finger horizontal drag pans history (vertical scroll still passes to ScrollView),
  // tap toggles crosshair inspection, and long-press opens alert-at-price directly!
  const pinchGesture = Gesture.Pinch()
    .runOnJS(true)
    .onBegin(() => {
      setView((prev) => ({ ...prev, anchorCount: Math.min(total || prev.count, Math.max(MIN_VISIBLE, prev.count)) }))
    })
    .onUpdate((e) => {
      if (total < 2 || !Number.isFinite(e.scale) || e.scale <= 0) return
      setView((prev) => {
        const target = Math.round(prev.anchorCount / e.scale)
        const nextCount = Math.min(maxVisible, Math.max(Math.min(MIN_VISIBLE, total), target))
        const nextMaxOff = Math.max(0, total - nextCount)
        const nextOffset = Math.min(prev.offset, nextMaxOff)
        if (prev.count === nextCount && prev.offset === nextOffset) return prev
        return { ...prev, count: nextCount, offset: nextOffset }
      })
    })

  const panGesture = Gesture.Pan()
    .runOnJS(true)
    .activeOffsetX([-8, 8])
    .failOffsetY([-12, 12])
    .onBegin(() => {
      setView((prev) => ({ ...prev, anchorOffset: prev.offset }))
    })
    .onUpdate((e) => {
      if (total <= clampedCount) {
        // When all candles fit on screen, horizontal drag scrubs the crosshair smoothly!
        updateInspectAt(e.x, e.y)
        return
      }
      const pxPerCandle = Math.max(4, plotWidth / clampedCount)
      const deltaCandles = Math.round(e.translationX / pxPerCandle)
      setView((prev) => {
        const nextOff = Math.min(maxOffset, Math.max(0, prev.anchorOffset + deltaCandles))
        return prev.offset === nextOff ? prev : { ...prev, offset: nextOff }
      })
    })

  const tapGesture = Gesture.Tap()
    .runOnJS(true)
    .maxDuration(260)
    .onEnd((e) => {
      if (inspectIdx !== null) {
        const idx = Math.min(
          visibleCandles.length - 1,
          Math.max(0, Math.floor((Math.max(0, Math.min(plotWidth - 1, e.x)) / plotWidth) * visibleCandles.length)),
        )
        if (idx === inspectIdx) {
          setInspectIdx(null)
          setInspectPrice(null)
          return
        }
      }
      updateInspectAt(e.x, e.y)
    })

  const longPressGesture = Gesture.LongPress()
    .runOnJS(true)
    .minDuration(300)
    .onStart((e) => {
      updateInspectAt(e.x, e.y)
      if (!onSetAlertAtPrice || !metrics) return
      const clampedY = Math.min(plotBottom, Math.max(PAD_TOP, e.y))
      const ratio = 1 - (clampedY - PAD_TOP) / plotHeight
      const price = metrics.min + ratio * (metrics.max - metrics.min)
      if (Number.isFinite(price) && price > 0) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
        onSetAlertAtPrice(price)
      }
    })

  const composedGesture = Gesture.Simultaneous(pinchGesture, Gesture.Race(panGesture, longPressGesture, tapGesture))

  const canRenderCandles = mode === 'candles' && visibleCandles.length >= 2 && metrics !== null
  const inspectedCandle = inspectIdx !== null && inspectIdx < visibleCandles.length ? visibleCandles[inspectIdx]! : null
  const isZoomedOrPanned =
    clampedOffset > 0 || (total > MIN_VISIBLE && clampedCount !== Math.min(DEFAULT_VISIBLE, total))

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 16,
        borderWidth: 1,
        gap: 8,
        padding: 10,
      }}
    >
      {/* Top Toolbar: Candles/Line + Indicators + Zoom controls */}
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 6 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {(['candles', 'line'] as const).map((m) => {
            const active = mode === m
            return (
              <AppPressable
                key={m}
                onPress={() => setMode(m)}
                style={{
                  backgroundColor: active ? colors.surface2 : 'transparent',
                  borderRadius: 7,
                  paddingHorizontal: 8,
                  paddingVertical: 4,
                }}
              >
                <Text
                  style={[
                    text.micro,
                    {
                      color: active ? colors.text : colors.textFaint,
                      fontFamily: active ? fonts.semibold : fonts.medium,
                      fontSize: 11,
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
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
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
                  backgroundColor: ind.active ? `${ind.color}1F` : 'transparent',
                  borderRadius: 6,
                  paddingHorizontal: 6,
                  paddingVertical: 3,
                }}
              >
                <Text
                  style={[
                    text.micro,
                    { color: ind.active ? ind.color : colors.textFaint, fontFamily: fonts.medium, fontSize: 10.5 },
                  ]}
                >
                  {ind.label}
                </Text>
              </AppPressable>
            ))}

            {/* Minimal zoom buttons */}
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 2, marginLeft: 2 }}>
              <AppPressable
                accessibilityLabel="Zoom out chart"
                onPress={() => zoomBy(1.35)}
                style={{
                  alignItems: 'center',
                  borderRadius: 6,
                  height: 24,
                  justifyContent: 'center',
                  width: 24,
                }}
              >
                <Minus color={colors.textFaint} size={13} />
              </AppPressable>
              <AppPressable
                accessibilityLabel="Zoom in chart"
                onPress={() => zoomBy(0.72)}
                style={{
                  alignItems: 'center',
                  borderRadius: 6,
                  height: 24,
                  justifyContent: 'center',
                  width: 24,
                }}
              >
                <Plus color={colors.textFaint} size={13} />
              </AppPressable>
              {isZoomedOrPanned ? (
                <AppPressable
                  accessibilityLabel="Reset chart zoom"
                  onPress={resetZoom}
                  style={{
                    alignItems: 'center',
                    borderRadius: 6,
                    height: 24,
                    justifyContent: 'center',
                    width: 24,
                  }}
                >
                  <RotateCcw color={colors.textMuted} size={12} />
                </AppPressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {/* Live OHLCV Crosshair Readout Bar (when inspecting a candle) */}
      {canRenderCandles && inspectedCandle ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(255,255,255,0.04)',
            borderRadius: 10,
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 10,
            paddingVertical: 6,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[text.micro, tabular, { color: colors.textMuted, fontSize: 10 }]}>
              {fmtCandleTime(inspectedCandle[0])}
            </Text>
            <Text style={[text.micro, tabular, { color: colors.text, fontSize: 11 }]}>
              {`O ${fmtShortPrice(inspectedCandle[1])}  H ${fmtShortPrice(inspectedCandle[2])}  L ${fmtShortPrice(inspectedCandle[3])}  C ${fmtShortPrice(inspectedCandle[4])}`}
            </Text>
          </View>
          {onSetAlertAtPrice && inspectPrice ? (
            <AppPressable
              accessibilityLabel="Set price alert at crosshair"
              onPress={() => onSetAlertAtPrice(inspectPrice)}
              style={{
                alignItems: 'center',
                backgroundColor: colors.accentTint,
                borderColor: colors.accent,
                borderRadius: 999,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 4,
              }}
            >
              <Bell color={colors.accent} size={11} />
              <Text style={[text.micro, tabular, { color: colors.accent, fontSize: 10 }]}>
                {fmtShortPrice(inspectPrice)}
              </Text>
            </AppPressable>
          ) : null}
        </View>
      ) : null}

      {/* Interactive Chart Canvas */}
      <View onLayout={onLayout} style={{ height: CHART_HEIGHT, justifyContent: 'center' }}>
        {empty ? (
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>{empty}</Text>
        ) : canRenderCandles ? (
          <GestureDetector gesture={composedGesture}>
            <View collapsable={false} style={{ flex: 1 }}>
              <Svg height={CHART_HEIGHT} width={width}>
                {(() => {
                  const { ema, ma, max, maxVol, min, vwap } = metrics
                  const span = Math.max(max - min, 1e-12)
                  const yAt = (p: number) => PAD_TOP + (1 - (p - min) / span) * plotHeight
                  const step = plotWidth / visibleCandles.length
                  const bodyW = Math.max(2, Math.min(11, step * 0.68))
                  const xAt = (i: number) => step * i + step / 2

                  const gridPrices = [max, (max + min) / 2, min]
                  const visibleLevels = levels.filter((lv) => lv.priceUsd >= min && lv.priceUsd <= max)
                  const lastCandle = visibleCandles[visibleCandles.length - 1]
                  const lastY = lastCandle ? yAt(lastCandle[4]) : null

                  return (
                    <>
                      {/* Horizontal price grid + right axis labels */}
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
                            <SvgText fill={colors.textFaint} fontSize={9.5} textAnchor="end" x={width - 2} y={gy + 3}>
                              {fmtShortPrice(gp)}
                            </SvgText>
                          </G>
                        )
                      })}

                      {/* Current live price line + pill */}
                      {lastCandle && lastY !== null && clampedOffset === 0 ? (
                        <G>
                          <Line
                            stroke="rgba(255,255,255,0.18)"
                            strokeDasharray="2,2"
                            strokeWidth={1}
                            x1={0}
                            x2={plotWidth}
                            y1={lastY}
                            y2={lastY}
                          />
                          <Rect
                            fill={lastCandle[4] >= lastCandle[1] ? colors.up : colors.down}
                            height={15}
                            rx={4}
                            width={52}
                            x={plotWidth + 3}
                            y={lastY - 7.5}
                          />
                          <SvgText
                            fill={colors.bg}
                            fontSize={8.5}
                            fontWeight="700"
                            textAnchor="middle"
                            x={plotWidth + 29}
                            y={lastY + 3}
                          >
                            {fmtShortPrice(lastCandle[4])}
                          </SvgText>
                        </G>
                      ) : null}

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
                            <Line stroke={col} strokeWidth={1.15} x1={cx} x2={cx} y1={yAt(h)} y2={yAt(l)} />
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
                              fill={colors.bg}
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

                      {/* Crosshair overlay when user taps or inspects */}
                      {inspectIdx !== null && inspectedCandle ? (
                        <G>
                          <Line
                            stroke="rgba(255,255,255,0.4)"
                            strokeDasharray="3,3"
                            strokeWidth={1}
                            x1={xAt(inspectIdx)}
                            x2={xAt(inspectIdx)}
                            y1={PAD_TOP}
                            y2={plotBottom}
                          />
                          {inspectPrice !== null ? (
                            <Line
                              stroke="rgba(255,255,255,0.3)"
                              strokeDasharray="3,3"
                              strokeWidth={1}
                              x1={0}
                              x2={plotWidth}
                              y1={yAt(inspectPrice)}
                              y2={yAt(inspectPrice)}
                            />
                          ) : null}
                        </G>
                      ) : null}
                    </>
                  )
                })()}
              </Svg>
            </View>
          </GestureDetector>
        ) : (
          <LineChart color={color} times={times} values={closes} />
        )}
      </View>

      {/* Clean monochrome timeframe selector (no neon pill competition) */}
      <View
        style={{
          borderTopColor: colors.hairline,
          borderTopWidth: 1,
          flexDirection: 'row',
          paddingTop: 6,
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
                backgroundColor: active ? colors.surface2 : 'transparent',
                borderRadius: 8,
                height: 28,
                justifyContent: 'center',
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text
                style={[
                  text.micro,
                  {
                    color: active ? colors.text : colors.textFaint,
                    fontFamily: active ? fonts.semibold : fonts.medium,
                    fontSize: 12,
                  },
                ]}
              >
                {item.label}
              </Text>
            </AppPressable>
          )
        })}
      </View>
    </View>
  )
}
