import { Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'

export type SafetyLabel = 'Safe' | 'Risky' | 'Danger' | 'Unknown'

const palette: Record<SafetyLabel, { bg: string; border: string; dot: string; fg: string }> = {
  Danger: { bg: colors.dangerBg, border: 'rgba(248,98,116,0.34)', dot: colors.down, fg: colors.dangerFg },
  Risky: { bg: colors.riskyBg, border: 'rgba(242,193,78,0.34)', dot: colors.riskyFg, fg: colors.riskyFg },
  Safe: { bg: colors.safeBg, border: 'rgba(97,238,129,0.32)', dot: colors.accent, fg: colors.safeFg },
  Unknown: { bg: colors.unknownBg, border: 'rgba(148,154,176,0.26)', dot: colors.unknownFg, fg: colors.unknownFg },
}

export function SafetyPill({ compact = false, label }: { compact?: boolean; label: SafetyLabel }) {
  const { bg, border, dot, fg } = palette[label]
  return (
    <View
      style={{
        alignItems: 'center',
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderColor: border,
        borderRadius: radius.pill,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 5,
        paddingHorizontal: compact ? 8 : 11,
        paddingVertical: compact ? 2 : 4,
      }}
    >
      <View style={{ backgroundColor: dot, borderRadius: 3, height: 5, width: 5 }} />
      <Text style={[compact ? text.micro : text.label, { color: fg }]}>{label}</Text>
    </View>
  )
}
