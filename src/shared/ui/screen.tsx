import type { PropsWithChildren } from 'react'
import { View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, SCREEN_MARGIN, TAB_BAR_HEIGHT } from '@/shared/tokens'
import { AppBackdrop } from '@/shared/ui/glass'

/** Edge-to-edge screen: background runs behind the system bars; content is padded by the insets. */
export function Screen({
  children,
  glowOnTop = false,
  style,
  tabbed = false,
}: PropsWithChildren<{ glowOnTop?: boolean; style?: StyleProp<ViewStyle>; tabbed?: boolean }>) {
  const insets = useSafeAreaInsets()
  return (
    <View
      style={[
        {
          backgroundColor: colors.bg,
          flex: 1,
          paddingBottom: tabbed ? TAB_BAR_HEIGHT + insets.bottom + 8 : insets.bottom + 16,
          paddingHorizontal: SCREEN_MARGIN,
          paddingTop: insets.top + 8,
        },
        style,
      ]}
    >
      {/* With glowOnTop the glow is drawn over the content, so a video under it gets the same tint as the page. */}
      {glowOnTop ? null : <AppBackdrop />}
      {children}
      {glowOnTop ? <AppBackdrop overlay /> : null}
    </View>
  )
}
