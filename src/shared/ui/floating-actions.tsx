import { Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'
import { GLASS_EDGE, GlassFill } from '@/shared/ui/glass'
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
          backgroundColor: 'rgba(60,60,66,0.55)',
          borderColor: GLASS_EDGE,
          borderRadius: 32,
          borderWidth: 1,
          height: 52,
          justifyContent: 'center',
          overflow: 'hidden',
        }}
        wrapperStyle={{ flex: 1 }}
      >
        <GlassFill blur strength={0.26} />
        <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 16 }}>{secondary.label}</Text>
      </AppPressable>
      <AppPressable
        onPress={primary.onPress}
        style={{
          alignItems: 'center',
          backgroundColor: colors.accent,
          borderColor: 'rgba(255,255,255,0.4)',
          borderRadius: 32,
          borderWidth: 1,
          height: 52,
          justifyContent: 'center',
          overflow: 'hidden',
        }}
        wrapperStyle={{ flex: 1 }}
      >
        <GlassFill strength={0.4} />
        <Text style={{ color: colors.accentInk, fontFamily: fonts.bold, fontSize: 16 }}>{primary.label}</Text>
      </AppPressable>
    </View>
  )
}
