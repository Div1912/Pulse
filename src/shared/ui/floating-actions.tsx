import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'
import { ButtonFrostCap, FrostSnowfall } from '@/shared/ui/frost-snow'
import { glass, GlassCluster, GlassFill, hasNativeLiquidGlass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

/**
 * Floating dual action dock above the bottom nav matching the reference split-pill silhouette:
 * Both buttons apply `-22deg` horizontal skew on an inner container (so `AppPressable`'s spring
 * scale transform never overwrites the angle), keeping parallel inner seams and upright text/icons.
 */
export function FloatingActions({
  frost = false,
  primary,
  secondary,
}: {
  frost?: boolean
  primary: { icon?: React.ReactNode; label: string; onPress: () => void }
  secondary: { icon?: React.ReactNode; label: string; onPress: () => void }
}) {
  const insets = useSafeAreaInsets()
  const nativeLiquid = hasNativeLiquidGlass()

  return (
    <GlassCluster
      pointerEvents="box-none"
      spacing={8}
      style={{
        bottom: insets.bottom + TAB_BAR_HEIGHT,
        flexDirection: 'row',
        gap: 8,
        left: 10,
        position: 'absolute',
        right: 10,
      }}
    >
      {frost ? <FrostSnowfall /> : null}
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
              blur
              glassEffectStyle="regular"
              intensity={50}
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
  )
}
