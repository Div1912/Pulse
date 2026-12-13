import { Text, View } from 'react-native'

import { usePracticeActive } from '@/features/practice/use-practice'
import { colors, radius, text } from '@/shared/tokens'

/** A thin strip shown while Practice mode is on, so practice numbers are never mistaken for real ones. */
export function PracticeBanner() {
  const active = usePracticeActive()
  if (!active) return null
  return (
    <View
      accessibilityRole="text"
      style={{
        backgroundColor: colors.riskyBg,
        borderRadius: radius.card,
        marginBottom: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}
    >
      <Text style={[text.caption, { color: colors.riskyFg }]}>Practice mode on · trades use practice money</Text>
    </View>
  )
}
