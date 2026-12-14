import { Text, View } from 'react-native'

import { formatPerpPrice } from '@/features/perps/perp-format'
import { colors, radius, tabular, text } from '@/shared/tokens'

type Mark = { key: string; label: string; value: number; color: string }

/** SL, entry, now and target on one line. Labels follow price order, so they always match the dots above them. */
export function LensRangeBar({
  entryUsd,
  nowTone,
  nowUsd,
  stopLossUsd,
  targetUsd,
}: {
  entryUsd: number | null
  nowUsd: number
  stopLossUsd: number | null
  targetUsd: number | null
  nowTone: 'green' | 'amber' | 'red'
}) {
  if (stopLossUsd === null || targetUsd === null || !(stopLossUsd > 0) || !(targetUsd > 0)) return null

  const pts = [stopLossUsd, targetUsd, nowUsd, ...(entryUsd !== null ? [entryUsd] : [])]
  const low = Math.min(...pts)
  const high = Math.max(...pts)
  const span = high - low
  if (!(span > 0)) return null

  const pct = (v: number) => Math.min(98, Math.max(2, ((v - low) / span) * 100))
  const slPos = pct(stopLossUsd)
  const tpPos = pct(targetUsd)
  const entryPos = entryUsd !== null ? pct(entryUsd) : null
  const nowPos = pct(nowUsd)

  const dotColor = nowTone === 'green' ? colors.accent : nowTone === 'amber' ? colors.riskyFg : colors.down

  const marks: Mark[] = [
    { color: colors.dangerFg, key: 'sl', label: 'SL', value: stopLossUsd },
    ...(entryUsd !== null ? [{ color: colors.textMuted, key: 'entry', label: 'Entry', value: entryUsd }] : []),
    { color: dotColor, key: 'now', label: 'Now', value: nowUsd },
    { color: colors.safeFg, key: 'tp', label: 'TP', value: targetUsd },
  ].sort((a, b) => a.value - b.value)

  return (
    <View style={{ gap: 8, paddingTop: 4 }}>
      <View
        style={{
          backgroundColor: colors.surface3,
          borderRadius: radius.pill,
          height: 8,
          justifyContent: 'center',
          position: 'relative',
        }}
      >
        {entryPos !== null ? (
          <>
            <View
              style={{
                backgroundColor: colors.downTint,
                borderRadius: radius.pill,
                height: 8,
                left: `${Math.min(slPos, entryPos)}%`,
                position: 'absolute',
                width: `${Math.abs(entryPos - slPos)}%`,
              }}
            />
            <View
              style={{
                backgroundColor: colors.upTint,
                borderRadius: radius.pill,
                height: 8,
                left: `${Math.min(entryPos, tpPos)}%`,
                position: 'absolute',
                width: `${Math.abs(tpPos - entryPos)}%`,
              }}
            />
            <View
              style={{
                backgroundColor: colors.textMuted,
                borderRadius: 2,
                height: 14,
                left: `${entryPos}%`,
                marginLeft: -1,
                position: 'absolute',
                width: 2,
              }}
            />
          </>
        ) : null}

        <View
          style={{
            backgroundColor: colors.down,
            borderRadius: 4,
            height: 8,
            left: `${slPos}%`,
            marginLeft: -4,
            position: 'absolute',
            width: 8,
          }}
        />
        <View
          style={{
            backgroundColor: colors.up,
            borderRadius: 4,
            height: 8,
            left: `${tpPos}%`,
            marginLeft: -4,
            position: 'absolute',
            width: 8,
          }}
        />
        <View
          style={{
            backgroundColor: dotColor,
            borderColor: colors.bg,
            borderRadius: 7,
            borderWidth: 2,
            height: 14,
            left: `${nowPos}%`,
            marginLeft: -7,
            position: 'absolute',
            width: 14,
          }}
        />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {marks.map((m) => (
          <Text key={m.key} style={[text.micro, tabular, { color: m.color }]}>
            {`${m.label} ${formatPerpPrice(m.value)}`}
          </Text>
        ))}
      </View>
    </View>
  )
}
