import { Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** Two wide buttons that float just above the bottom bar: a dark one on the left, the accent one on the right. */
export function FloatingActions({
  primary,
  secondary,
}: {
  primary: { label: string; onPress: () => void }
  secondary: { label: string; onPress: () => void }
}) {
  const insets = useSafeAreaInsets()
  return (
    <View
      pointerEvents="box-none"
      style={{
        bottom: insets.bottom + TAB_BAR_HEIGHT,
        flexDirection: 'row',
        gap: 12,
        left: 0,
        position: 'absolute',
        right: 0,
      }}
    >
      <AppPressable
        onPress={secondary.onPress}
        style={{
          alignItems: 'center',
          backgroundColor: colors.surface2,
          borderColor: colors.hairline,
          borderRadius: 32,
          borderWidth: 1,
          height: 56,
          justifyContent: 'center',
        }}
        wrapperStyle={{ flex: 1 }}
      >
        <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 17 }}>{secondary.label}</Text>
      </AppPressable>
      <AppPressable
        onPress={primary.onPress}
        style={{
          alignItems: 'center',
          backgroundColor: colors.accent,
          borderRadius: 32,
          height: 56,
          justifyContent: 'center',
        }}
        wrapperStyle={{ flex: 1 }}
      >
        <Text style={{ color: colors.accentInk, fontFamily: fonts.bold, fontSize: 17 }}>{primary.label}</Text>
      </AppPressable>
    </View>
  )
}
