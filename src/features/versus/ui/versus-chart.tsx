import { useMemo, useState } from 'react'
import { Text, View } from 'react-native'
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg'

import type { VersusRange } from '@/shared/api/types'
import { colors, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { useScrub } from '@/shared/ui/use-scrub'

const RANGES: { id: VersusRange; label: string }[] = [
  { id: '1h', label: '1H' },
  { id: '1d', label: '1D' },
  { id: '7d', label: '1W' },
  { id: '30d', label: '1M' },
]

const PAD_TOP = 10
const PAD_BOTTOM = 10
const AXIS_WIDTH = 54

function formatTick(v: number, mode: 'ratio' | 'performance') {
  if (mode === 'performance') return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`
  if (v >= 100) return v.toFixed(1)
  if (v >= 1) return v.toFixed(3)
  if (v >= 0.01) return v.toFixed(4)
  return v.toFixed(5)
}

function formatWhen(sec: number) {
  const d = new Date(sec * 1000)
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

/**
 * Interactive area chart with right-side Y-axis ticks, hairline grid, scrub cursor, and 1H/1D/1W/1M pills.
 * Matches the Versus pair chart design for both Ratio and Performance views.
 */
export function VersusChart({
  color,
  height = 148,
  mode,
  onRangeChange,
  points,
  range,
}: {
  color: string
  height?: number
  mode: 'ratio' | 'performance'
  onRangeChange: (r: VersusRange) => void
  points: [number, number][]
  range: VersusRange
}) {
  const [totalWidth, setTotalWidth] = useState(0)
  const plotWidth = Math.max(0, totalWidth - AXIS_WIDTH)
  const values = useMemo(() => points.map((p) => p[1]), [points])
  const { handlers, index } = useScrub(plotWidth, values.length)

  const { area, line, xs, ys, ticks } = useMemo(() => {
    if (plotWidth <= 0 || values.length < 2) {
      return { area: '', line: '', ticks: [] as { label: string; y: number }[], xs: [] as number[], ys: [] as number[] }
    }
    const rawMin = Math.min(...values)
    const rawMax = Math.max(...values)
    const pad = (rawMax - rawMin) * 0.08 || Math.abs(rawMax) * 0.02 || 0.01
    const min = rawMin - pad
    const max = rawMax + pad
    const span = max - min || 1
    const x = (i: number) => (i / (values.length - 1)) * plotWidth
    const y = (v: number) => PAD_TOP + (1 - (v - min) / span) * (height - PAD_TOP - PAD_BOTTOM)
    const xs = values.map((_, i) => x(i))
    const ys = values.map((v) => y(v))
    const line = values.map((_, i) => `${i === 0 ? 'M' : 'L'}${xs[i]!.toFixed(1)} ${ys[i]!.toFixed(1)}`).join(' ')
    const area = `${line} L${plotWidth.toFixed(1)} ${height} L0 ${height} Z`
    const steps = [max, min + span * 0.66, min + span * 0.33, min]
    const ticks = steps.map((v) => ({ label: formatTick(v, mode), y: y(v) }))
    return { area, line, ticks, xs, ys }
  }, [height, mode, plotWidth, values])

  const hit = index !== null && index < points.length ? index : null

  return (
    <View style={{ gap: 10 }}>
      <View
        {...handlers}
        onLayout={(e) => setTotalWidth(e.nativeEvent.layout.width)}
        style={{ height, position: 'relative' }}
      >
        {line ? (
          <Svg height={height} width={totalWidth}>
            <Defs>
              <LinearGradient id="vsFill" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                <Stop offset="1" stopColor={color} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {ticks.map((t, i) => (
              <Line
                key={i}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
                strokeWidth={1}
                x1={0}
                x2={plotWidth}
                y1={t.y}
                y2={t.y}
              />
            ))}
            <Path d={area} fill="url(#vsFill)" />
            <Path d={line} fill="none" stroke={color} strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.2} />
            {hit !== null ? (
              <>
                <Line stroke="rgba(255,255,255,0.28)" strokeWidth={1} x1={xs[hit]} x2={xs[hit]} y1={0} y2={height} />
                <Circle cx={xs[hit]} cy={ys[hit]} fill={colors.bg} r={4.5} stroke={color} strokeWidth={2.5} />
              </>
            ) : null}
          </Svg>
        ) : (
          <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
            <Text style={[text.caption, { color: colors.textFaint }]}>Loading pair chart…</Text>
          </View>
        )}

        {/* Right Y-axis labels */}
        {ticks.map((t, i) => (
          <Text
            key={i}
            pointerEvents="none"
            style={[
              text.micro,
              tabular,
              {
                color: colors.textFaint,
                position: 'absolute',
                right: 0,
                textAlign: 'right',
                top: Math.max(0, Math.min(height - 14, t.y - 7)),
                width: AXIS_WIDTH - 4,
              },
            ]}
          >
            {t.label}
          </Text>
        ))}

        {/* Touch scrub readout */}
        {hit !== null ? (
          <View
            pointerEvents="none"
            style={{
              backgroundColor: 'rgba(17,18,20,0.92)',
              borderColor: colors.hairline,
              borderRadius: 10,
              borderWidth: 1,
              left: 4,
              paddingHorizontal: 8,
              paddingVertical: 4,
              position: 'absolute',
              top: 2,
            }}
          >
            <Text style={[text.label, tabular, { color: colors.text }]}>{formatTick(points[hit]![1], mode)}</Text>
            <Text style={[text.micro, { color: colors.textMuted }]}>{formatWhen(points[hit]![0])}</Text>
          </View>
        ) : null}
      </View>

      {/* Timeframe segmented bar */}
      <View
        style={{
          backgroundColor: colors.surface2,
          borderColor: colors.hairline,
          borderRadius: 12,
          borderWidth: 1,
          flexDirection: 'row',
          padding: 3,
        }}
      >
        {RANGES.map((r) => {
          const active = r.id === range
          return (
            <AppPressable
              key={r.id}
              accessibilityLabel={`${r.label} timeframe`}
              onPress={() => onRangeChange(r.id)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                borderRadius: 9,
                justifyContent: 'center',
                minHeight: 30,
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text style={[text.micro, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                {r.label}
              </Text>
            </AppPressable>
          )
        })}
      </View>
    </View>
  )
}
