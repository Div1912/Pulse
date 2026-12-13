import * as Haptics from 'expo-haptics'
import { Delete } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { colors, fonts, radius } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const SHORTCUTS = ['MAX', '75%', '50%', 'CLEAR'] as const
export type Shortcut = (typeof SHORTCUTS)[number]

/** Four shortcut chips on the left, a 3×4 number pad on the right (the Trade amount entry). */
export function TradeKeypad({
  disabledShortcuts,
  onKey,
  onShortcut,
}: {
  disabledShortcuts: boolean
  onKey: (key: string) => void
  onShortcut: (shortcut: Shortcut) => void
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ gap: 10, width: 92 }}>
        {SHORTCUTS.map((label) => {
          const off = disabledShortcuts && label !== 'CLEAR'
          return (
            <AppPressable
              accessibilityLabel={label}
              disabled={off}
              key={label}
              onPress={() => onShortcut(label)}
              style={{
                alignItems: 'center',
                backgroundColor: colors.surface,
                borderRadius: radius.pill,
                height: 52,
                justifyContent: 'center',
                opacity: off ? 0.4 : 1,
              }}
            >
              <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 15 }}>{label}</Text>
            </AppPressable>
          )
        })}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap' }}>
        {KEYS.map((key) => (
          <AppPressable
            accessibilityLabel={key === 'back' ? 'Delete' : key}
            haptic={false}
            key={key}
            onPress={() => {
              void Haptics.selectionAsync()
              onKey(key)
            }}
            style={{ alignItems: 'center', height: 62, justifyContent: 'center' }}
            wrapperStyle={{ width: '33.33%' }}
          >
            {key === 'back' ? (
              <Delete color={colors.textMuted} size={24} />
            ) : (
              <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 28 }}>{key}</Text>
            )}
          </AppPressable>
        ))}
      </View>
    </View>
  )
}
