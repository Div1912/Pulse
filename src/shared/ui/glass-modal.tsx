import type { ReactNode } from 'react'
import { Modal, Pressable, Text, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, text } from '@/shared/tokens'
import { glass, GlassFill, hasNativeLiquidGlass } from '@/shared/ui/glass'

/**
 * Reusable Liquid Glass modal / bottom sheet.
 * - iOS 26+: native `GlassView` (`expo-glass-effect`)
 * - Older iOS: `BlurView` (`systemChromeMaterialDark`)
 * - Android: smoky dark-purple frosted sheet with reflective rim
 */
export function GlassModal({
  animationType = 'slide',
  children,
  onClose,
  placement = 'bottom',
  style,
  title,
  visible,
}: {
  animationType?: 'fade' | 'slide' | 'none'
  children: ReactNode
  onClose: () => void
  placement?: 'bottom' | 'center'
  style?: StyleProp<ViewStyle>
  title?: string
  visible: boolean
}) {
  const insets = useSafeAreaInsets()
  const nativeLiquid = hasNativeLiquidGlass()

  return (
    <Modal animationType={animationType} onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <Pressable
        accessibilityLabel="Close"
        onPress={onClose}
        style={{
          alignItems: placement === 'center' ? 'center' : undefined,
          backgroundColor: 'rgba(0,0,0,0.62)',
          flex: 1,
          justifyContent: placement === 'center' ? 'center' : 'flex-end',
          padding: placement === 'center' ? 24 : 0,
        }}
      >
        <Pressable
          style={[
            {
              alignSelf: 'stretch',
              backgroundColor: nativeLiquid ? 'transparent' : glass.fillModal,
              borderColor: nativeLiquid ? 'transparent' : glass.edge,
              borderRadius: placement === 'center' ? 28 : 0,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              borderWidth: nativeLiquid ? 0 : 1,
              gap: 12,
              overflow: 'hidden',
              padding: 20,
              paddingBottom: placement === 'bottom' ? insets.bottom + 20 : 20,
            },
            glass.shadow,
            style,
          ]}
        >
          <GlassFill
            blur
            glassEffectStyle="regular"
            intensity={54}
            strength={0.22}
            tintColor={glass.iosRegularTint}
          />
          {title ? <Text style={[text.title, { color: colors.text }]}>{title}</Text> : null}
          {children}
        </Pressable>
      </Pressable>
    </Modal>
  )
}
