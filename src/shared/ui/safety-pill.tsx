import { Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'

export type SafetyLabel = 'Safe' | 'Risky' | 'Danger' | 'Unknown'

const palette: Record<SafetyLabel, { bg: string; fg: string }> = {
  Danger: { bg: colors.dangerBg, fg: colors.dangerFg },
  Risky: { bg: colors.riskyBg, fg: colors.riskyFg },
  Safe: { bg: colors.safeBg, fg: colors.safeFg },
  Unknown: { bg: colors.unknownBg, fg: colors.unknownFg },
}

export function SafetyPill({ label }: { label: SafetyLabel }) {
  const { bg, fg } = palette[label]
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        backgroundColor: bg,
        borderRadius: radius.pill,
        paddingHorizontal: 12,
        paddingVertical: 4,
      }}
    >
      <Text style={[text.label, { color: fg }]}>{label}</Text>
    </View>
  )
}
