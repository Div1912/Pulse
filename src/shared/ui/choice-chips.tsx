import { Text } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { glass, GlassCluster, GlassFill, hasNativeLiquidGlass } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

export type Choice<T extends string | number | null> = { id: string; label: string; value: T }

/** Equal-width chip row matching the mockup: active = solid Pulse accent + dark ink; inactive = frosted glass. */
export function ChoiceChips<T extends string | number | null>({
  choices,
  onChange,
  value,
}: {
  choices: readonly Choice<T>[]
  onChange: (value: T) => void
  value: T
}) {
  const nativeLiquid = hasNativeLiquidGlass()

  return (
    <GlassCluster spacing={8} style={{ flexDirection: 'row', gap: 8 }}>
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
              backgroundColor: selected ? colors.accent : nativeLiquid ? 'transparent' : glass.fillCard,
              borderColor: selected ? colors.accent : nativeLiquid ? 'transparent' : glass.edgeSubtle,
              borderRadius: radius.chip,
              borderWidth: selected ? 1 : nativeLiquid ? 0 : 1,
              height: 44,
              justifyContent: 'center',
              overflow: 'hidden',
            }}
            wrapperStyle={{ flex: 1 }}
          >
            {selected ? null : (
              <GlassFill blur={nativeLiquid} glassEffectStyle="clear" interactive strength={0.16} />
            )}
            <Text style={[text.label, { color: selected ? colors.accentInk : colors.text }]}>{choice.label}</Text>
          </AppPressable>
        )
      })}
    </GlassCluster>
  )
}
