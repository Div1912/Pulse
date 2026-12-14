import { useStore } from '@nanostores/react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useReducedMotion } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'
import { $homeDockOpen, homeDockProgress } from '@/shared/ui/floating-dock-state'
import { ButtonFrostCap, FrostSnowfall } from '@/shared/ui/frost-snow'
import { glass, GlassCluster, GlassFill, hasNativeLiquidGlass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

/**
 * Floating dual action dock above the bottom nav matching the reference split-pill silhouette:
 * Both buttons apply `-22deg` horizontal skew on an inner container (so `AppPressable`'s spring
 * scale transform never overwrites the angle), keeping parallel inner seams and upright text/icons.
 * When `scrollDocked` is enabled, it starts tucked behind BottomNav and pops out smoothly on scroll.
 */
export function FloatingActions({
  frost = false,
  primary,
  scrollDocked = false,
  secondary,
}: {
  frost?: boolean
  primary: { icon?: React.ReactNode; label: string; onPress: () => void }
  scrollDocked?: boolean
  secondary: { icon?: React.ReactNode; label: string; onPress: () => void }
}) {
  const insets = useSafeAreaInsets()
  const nativeLiquid = hasNativeLiquidGlass()
  const dockOpen = useStore($homeDockOpen)
  const reducedMotion = Boolean(useReducedMotion())
  const isVisible = !scrollDocked || dockOpen

  const dockStyle = useAnimatedStyle(() => {
    if (!scrollDocked) {
      return {
        opacity: 1,
        transform: [{ translateY: 0 }, { scale: 1 }],
      }
    }
    const p = homeDockProgress.value
    if (reducedMotion) {
      return {
        opacity: p > 0.5 ? 1 : 0,
        transform: [{ translateY: p > 0.5 ? 0 : 64 }, { scale: 1 }],
      }
    }
    return {
      opacity: interpolate(p, [0, 0.24, 0.58, 1], [0, 0, 0.94, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(p, [0, 1], [64, 0], Extrapolation.EXTEND) },
        { scale: interpolate(p, [0, 1], [0.88, 1], Extrapolation.EXTEND) },
      ],
    }
  })

  return (
    <Animated.View
      accessibilityElementsHidden={!isVisible}
      importantForAccessibility={isVisible ? 'auto' : 'no-hide-descendants'}
      pointerEvents={isVisible ? 'box-none' : 'none'}
      style={[
        {
          bottom: insets.bottom + TAB_BAR_HEIGHT,
          left: 10,
          position: 'absolute',
          right: 10,
        },
        dockStyle,
      ]}
    >
      <GlassCluster
        pointerEvents={isVisible ? 'box-none' : 'none'}
        spacing={8}
        style={{
          flexDirection: 'row',
          gap: 8,
        }}
      >
        {frost && isVisible ? <FrostSnowfall active={isVisible} /> : null}
        <AppPressable
          accessibilityLabel={secondary.label}
          onPress={secondary.onPress}
          style={{ height: 52 }}
          wrapperStyle={{ flex: 1 }}
        >
          <View
            style={[
              {
                alignItems: 'center',
                backgroundColor: nativeLiquid ? 'transparent' : glass.fillDark,
                borderBottomLeftRadius: 26,
                borderBottomRightRadius: 6,
                borderColor: nativeLiquid ? 'transparent' : glass.edge,
                borderTopLeftRadius: 26,
                borderTopRightRadius: 6,
                borderWidth: nativeLiquid ? 0 : 1,
                height: 52,
                justifyContent: 'center',
                overflow: 'hidden',
                paddingHorizontal: 14,
                transform: [{ skewX: '-22deg' }],
              },
              glass.shadow,
            ]}
          >
            <View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { transform: [{ skewX: '22deg' }], marginHorizontal: -16 }]}
            >
              <GlassFill
                blur={isVisible}
                glassEffectStyle="regular"
                intensity={48}
                interactive
                strength={0.14}
                tintColor={glass.iosRegularTint}
              />
            </View>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, transform: [{ skewX: '22deg' }] }}>
              {secondary.icon}
              <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 15.5 }}>{secondary.label}</Text>
            </View>
          </View>
          {frost ? <ButtonFrostCap holly side="left" /> : null}
        </AppPressable>

        <AppPressable
          accessibilityLabel={primary.label}
          onPress={primary.onPress}
          style={{ height: 52 }}
          wrapperStyle={{ flex: 1 }}
        >
          <View
            style={[
              {
                alignItems: 'center',
                backgroundColor: colors.accent,
                borderBottomLeftRadius: 6,
                borderBottomRightRadius: 26,
                borderColor: glass.accentEdge,
                borderTopLeftRadius: 6,
                borderTopRightRadius: 26,
                borderWidth: 1,
                height: 52,
                justifyContent: 'center',
                overflow: 'hidden',
                paddingHorizontal: 14,
                transform: [{ skewX: '-22deg' }],
              },
              glass.accentGlow,
            ]}
          >
            <Sheen strength={0.28} />
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, transform: [{ skewX: '22deg' }] }}>
              {primary.icon}
              <Text style={{ color: colors.accentInk, fontFamily: fonts.bold, fontSize: 15.5 }}>{primary.label}</Text>
            </View>
          </View>
          {frost ? <ButtonFrostCap side="right" /> : null}
        </AppPressable>
      </GlassCluster>
    </Animated.View>
  )
}
