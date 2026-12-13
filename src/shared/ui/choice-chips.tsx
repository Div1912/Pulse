import { Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { GLASS_EDGE, GLASS_FILL, GlassFill } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

export type Choice<T extends string | number | null> = { id: string; label: string; value: T }

/** Equal-width chip row. Selected = accent outline on the accent tint (same as the buy-amount chips). */
export function ChoiceChips<T extends string | number | null>({
  choices,
  onChange,
  value,
}: {
  choices: readonly Choice<T>[]
  onChange: (value: T) => void
  value: T
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {choices.map((choice) => {
        const selected = choice.value === value
        return (
          <AppPressable
            accessibilityLabel={choice.label}
            accessibilityState={{ selected }}
            key={choice.id}
            onPress={() => onChange(choice.value)}
            style={{
              alignItems: 'center',
              backgroundColor: selected ? colors.accentTint : GLASS_FILL,
              borderColor: selected ? colors.accent : GLASS_EDGE,
              overflow: 'hidden',
              borderRadius: radius.chip,
              borderWidth: 1.5,
              height: 44,
              justifyContent: 'center',
            }}
            wrapperStyle={{ flex: 1 }}
          >
            <GlassFill strength={selected ? 0.1 : 0.16} />
            <Text style={[text.label, { color: selected ? colors.accent : colors.text }]}>{choice.label}</Text>
          </AppPressable>
        )
      })}
    </View>
  )
}
