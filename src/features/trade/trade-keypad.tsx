import * as Haptics from 'expo-haptics'
import { Delete } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { colors, fonts, radius, tabular } from '@/shared/tokens'
import { GLASS_EDGE, GLASS_FILL, glass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'] as const
const SHORTCUTS = ['MAX', '75%', '50%', 'CLEAR'] as const
export type Shortcut = (typeof SHORTCUTS)[number]

/** Four frosted shortcut chips on the left, a 3×4 tactile terminal number pad on the right. */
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
      <View style={{ gap: 8, width: 88 }}>
        {SHORTCUTS.map((label) => {
          const off = disabledShortcuts && label !== 'CLEAR'
          const isClear = label === 'CLEAR'
          return (
            <AppPressable
              accessibilityLabel={label}
              disabled={off}
              key={label}
              onPress={() => onShortcut(label)}
              style={{
                alignItems: 'center',
                backgroundColor: isClear ? glass.fillQuiet : GLASS_FILL,
                borderColor: isClear ? glass.edgeSubtle : GLASS_EDGE,
                borderRadius: radius.pill,
                borderWidth: 1,
                height: 48,
                justifyContent: 'center',
                opacity: off ? 0.38 : 1,
                overflow: 'hidden',
              }}
            >
              <Sheen strength={0.16} />
              <Text
                style={{
                  color: isClear ? colors.textMuted : colors.text,
                  fontFamily: fonts.bold,
                  fontSize: 13.5,
                }}
              >
                {label}
              </Text>
            </AppPressable>
          )
        })}
      </View>
      <View
        style={{
          backgroundColor: 'rgba(255,255,255,0.03)',
          borderColor: glass.edgeSubtle,
          borderRadius: 22,
          borderWidth: 1,
          flex: 1,
          flexDirection: 'row',
          flexWrap: 'wrap',
          overflow: 'hidden',
          paddingVertical: 2,
        }}
      >
        {KEYS.map((key) => (
          <AppPressable
            accessibilityLabel={key === 'back' ? 'Delete' : key}
            haptic={false}
            key={key}
            onPress={() => {
              void Haptics.selectionAsync()
              onKey(key)
            }}
            style={{ alignItems: 'center', height: 54, justifyContent: 'center' }}
            wrapperStyle={{ width: '33.33%' }}
          >
            {key === 'back' ? (
              <Delete color={colors.textMuted} size={22} />
            ) : (
              <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 25 }]}>{key}</Text>
            )}
          </AppPressable>
        ))}
      </View>
    </View>
  )
}
