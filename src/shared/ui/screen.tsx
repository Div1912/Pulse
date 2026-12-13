import type { PropsWithChildren } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, SCREEN_MARGIN } from '@/shared/tokens'

/** Edge-to-edge screen: background runs behind the system bars; content is padded by the insets. */
export function Screen({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const insets = useSafeAreaInsets()
  return (
    <View
      style={[
        {
          backgroundColor: colors.bg,
          flex: 1,
          paddingBottom: insets.bottom + 16,
          paddingHorizontal: SCREEN_MARGIN,
          paddingTop: insets.top + 8,
        },
        style,
      ]}
    >
      {children}
    </View>
  )
}
