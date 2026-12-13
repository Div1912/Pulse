import { BlurTargetView } from 'expo-blur'
import { useRef, useState, type ComponentRef, type PropsWithChildren, type ReactNode, type RefObject } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, SCREEN_MARGIN } from '@/shared/tokens'
import { AppBackdrop, BlurTargetContext } from '@/shared/ui/glass'

/**
 * Edge-to-edge screen:
 * - On tabbed screens (`tabbed = true`), `paddingBottom` is `0` so scroll content runs edge-to-edge
 *   directly underneath `FloatingActions` and `BottomNav`, giving real-time Liquid Glass blur diffusion!
 * - Publishes `RefObject` targets via `onLayout` so `expo-blur`'s `BlurView` mounts with a guaranteed
 *   live native view handle while satisfying React Compiler ref rules.
 */
export function Screen({
  children,
  floating,
  glowOnTop = false,
  style,
  tabbed = false,
}: PropsWithChildren<{ floating?: ReactNode; glowOnTop?: boolean; style?: StyleProp<ViewStyle>; tabbed?: boolean }>) {
  const insets = useSafeAreaInsets()
  const backdropRawRef = useRef<ComponentRef<typeof View>>(null)
  const contentRawRef = useRef<ComponentRef<typeof View>>(null)
  const [backdropTarget, setBackdropTarget] = useState<RefObject<ComponentRef<typeof View> | null> | null>(null)
  const [contentTarget, setContentTarget] = useState<RefObject<ComponentRef<typeof View> | null> | null>(null)

  const bodyStyle: StyleProp<ViewStyle> = [
    {
      backgroundColor: colors.bg,
      flex: 1,
      paddingBottom: tabbed ? 0 : insets.bottom + 16,
      paddingHorizontal: SCREEN_MARGIN,
      paddingTop: insets.top + 8,
    },
    style,
  ]

  if (floating) {
    return (
      <View style={{ backgroundColor: colors.bg, flex: 1 }}>
        <BlurTargetView
          onLayout={() => {
            const node = contentRawRef.current
            if (node) setContentTarget((prev) => prev ?? { current: node })
          }}
          ref={contentRawRef}
          style={bodyStyle}
        >
          <BlurTargetView
            onLayout={() => {
              const node = backdropRawRef.current
              if (node) setBackdropTarget((prev) => prev ?? { current: node })
            }}
            pointerEvents="none"
            ref={backdropRawRef}
            style={StyleSheet.absoluteFill}
          >
            <AppBackdrop />
          </BlurTargetView>
          <BlurTargetContext.Provider value={backdropTarget}>{children}</BlurTargetContext.Provider>
        </BlurTargetView>
        <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { marginHorizontal: SCREEN_MARGIN }]}>
          <BlurTargetContext.Provider value={contentTarget}>{floating}</BlurTargetContext.Provider>
        </View>
      </View>
    )
  }

  return (
    <View style={bodyStyle}>
      {glowOnTop ? null : (
        <BlurTargetView
          onLayout={() => {
            const node = backdropRawRef.current
            if (node) setBackdropTarget((prev) => prev ?? { current: node })
          }}
          pointerEvents="none"
          ref={backdropRawRef}
          style={StyleSheet.absoluteFill}
        >
          <AppBackdrop />
        </BlurTargetView>
      )}
      <BlurTargetContext.Provider value={glowOnTop ? null : backdropTarget}>{children}</BlurTargetContext.Provider>
      {glowOnTop ? <AppBackdrop overlay /> : null}
    </View>
  )
}
