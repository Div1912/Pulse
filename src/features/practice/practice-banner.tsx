import { Zap } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { usePracticeActive } from '@/features/practice/use-practice'
import { colors, text } from '@/shared/tokens'

/** Subtle lime-tinted Practice mode strip matching the app's accent palette. */
export function PracticeBanner() {
  const active = usePracticeActive()
  if (!active) return null
  return (
    <View
      accessibilityRole="text"
      style={{
        alignItems: 'center',
        backgroundColor: 'rgba(97,238,129,0.08)',
        borderColor: 'rgba(97,238,129,0.24)',
        borderRadius: 12,
        borderWidth: 1,
        flexDirection: 'row',
        gap: 7,
        marginBottom: 8,
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}
    >
      <Zap color={colors.accent} size={13} strokeWidth={2.2} />
      <Text style={[text.caption, { color: colors.safeFg }]}>Practice mode on · trades use practice money</Text>
    </View>
  )
}
