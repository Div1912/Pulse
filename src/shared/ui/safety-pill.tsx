import { Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'

export type SafetyLabel = 'Safe' | 'Risky' | 'Danger' | 'Unknown'

const palette: Record<SafetyLabel, { bg: string; fg: string }> = {
  Danger: { bg: colors.dangerBg, fg: colors.dangerFg },
  Risky: { bg: colors.riskyBg, fg: colors.riskyFg },
  Safe: { bg: colors.safeBg, fg: colors.safeFg },
  Unknown: { bg: colors.unknownBg, fg: colors.unknownFg },
}

export function SafetyPill({ compact = false, label }: { compact?: boolean; label: SafetyLabel }) {
  const { bg, fg } = palette[label]
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: compact ? 8 : 12,
        paddingVertical: compact ? 1 : 4,
      }}
    >
      <Text style={[compact ? text.micro : text.label, { color: fg }]}>{label}</Text>
    </View>
  )
}
