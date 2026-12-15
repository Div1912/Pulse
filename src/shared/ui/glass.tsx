import { BlurView } from 'expo-blur'
import type { GlassStyle } from 'expo-glass-effect'
import { createContext, memo, useContext, type ComponentRef, type ReactNode, type RefObject } from 'react'
import {
  Platform,
  StyleSheet,
  View,
  type ColorValue,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

import { colors } from '@/shared/tokens'

type ExpoGlassEffectModule = typeof import('expo-glass-effect')

let cachedGlassModule: ExpoGlassEffectModule | null | undefined

function getExpoGlassModule(): ExpoGlassEffectModule | null {
  if (cachedGlassModule !== undefined) return cachedGlassModule
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedGlassModule = require('expo-glass-effect') as ExpoGlassEffectModule
  } catch {
    cachedGlassModule = null
  }
  return cachedGlassModule
}

/**
 * Checks official Expo Liquid Glass availability on iOS 26+ using both
 * `isGlassEffectAPIAvailable()` and `isLiquidGlassAvailable()`.
 */
export function hasNativeLiquidGlass(): boolean {
  if (Platform.OS !== 'ios') return false
  const mod = getExpoGlassModule()
  if (!mod) return false
  try {
    return mod.isGlassEffectAPIAvailable() && mod.isLiquidGlassAvailable()
  } catch {
    return false
  }
}

/** Target view behind glass surfaces, used by Android's BlurView (`dimezisBlurViewSdk31Plus`). */
export const BlurTargetContext = createContext<RefObject<ComponentRef<typeof View> | null> | null>(null)

const iosShadow: ViewStyle =
  Platform.OS === 'ios'
    ? {
        shadowColor: '#000000',
        shadowOffset: { height: 8, width: 0 },
        shadowOpacity: 0.32,
        shadowRadius: 18,
      }
    : {}

const iosAccentShadow: ViewStyle =
  Platform.OS === 'ios'
    ? {
        shadowColor: colors.accent,
        shadowOffset: { height: 6, width: 0 },
        shadowOpacity: 0.28,
        shadowRadius: 16,
      }
    : {}

/**
 * Proper deep black surface tokens + rich dark Liquid Glass overlay tokens for the lower bars.
 */
export const glass = {
  accentEdge: 'rgba(255,255,255,0.28)',
  accentFill: colors.accent,
  accentGlow: iosAccentShadow,
  edge: 'rgba(255,255,255,0.13)',
  edgeStrong: 'rgba(255,255,255,0.2)',
  edgeSubtle: 'rgba(255,255,255,0.075)',
  fill: '#131417',
  fillCard: '#111214',
  fillDark: 'rgba(12,13,16,0.58)',
  fillModal: 'rgba(16,17,20,0.96)',
  fillQuiet: '#16171B',
  iosAccentTint: 'rgba(97,238,129,0.82)',
  iosClearTint: 'rgba(12,13,16,0.28)',
  iosRegularTint: 'rgba(12,13,16,0.48)',
  shadow: iosShadow,
  tabActive: 'rgba(97,238,129,0.11)',
  tabBarFill: 'rgba(12,13,16,0.62)',
} as const

export const GLASS_EDGE = glass.edge
export const GLASS_FILL = glass.fill

/** Wraps adjacent glass controls in `expo-glass-effect`'s `GlassContainer` on iOS 26+. */
export function GlassCluster({
  children,
  spacing = 12,
  style,
  ...rest
}: ViewProps & { children?: ReactNode; spacing?: number }) {
  const mod = hasNativeLiquidGlass() ? getExpoGlassModule() : null
  if (mod) {
    const NativeGlassContainer = mod.GlassContainer
    return (
      <NativeGlassContainer spacing={spacing} style={style} {...rest}>
        {children}
      </NativeGlassContainer>
    )
  }
  return (
    <View style={style} {...rest}>
      {children}
    </View>
  )
}

/** Crisp 1px top-edge highlight only (no milky white body wash over black surfaces). */
export const Sheen = memo(function Sheen({ strength = 0.1 }: { strength?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        backgroundColor: `rgba(255,255,255,${Math.min(0.14, strength * 0.5).toFixed(3)})`,
        height: 1,
        left: 0,
        position: 'absolute',
        right: 0,
        top: 0,
      }}
    />
  )
})

/**
 * Platform-native Liquid Glass / Frosted Blur fill used on the floating bars and glass pills:
 * - iOS 26+: native `GlassView` from `expo-glass-effect`
 * - Older iOS: `BlurView` (`dark`)
 * - Android: `BlurView` (`dimezisBlurViewSdk31Plus`, `tint="dark"` over deep obsidian `glass.fillDark`
 *   so blur stays rich dark glass without grey haze)
 */
export function GlassFill({
  blur = false,
  blurTarget: explicitTarget,
  glassEffectStyle = 'regular',
  intensity = 46,
  interactive = false,
  strength = 0.1,
  tintColor,
}: {
  blur?: boolean
  blurTarget?: RefObject<ComponentRef<typeof View> | null> | null
  glassEffectStyle?: Exclude<GlassStyle, 'none'>
  intensity?: number
  interactive?: boolean
  strength?: number
  tintColor?: ColorValue
}) {
  const contextTarget = useContext(BlurTargetContext)
  const blurTarget = explicitTarget ?? contextTarget
  const mod = blur && hasNativeLiquidGlass() ? getExpoGlassModule() : null

  if (mod) {
    const NativeGlassView = mod.GlassView
    const resolvedTint = tintColor ?? (glassEffectStyle === 'clear' ? glass.iosClearTint : glass.iosRegularTint)
    return (
      <NativeGlassView
        colorScheme="dark"
        glassEffectStyle={glassEffectStyle}
        isInteractive={interactive}
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        tintColor={resolvedTint}
      />
    )
  }

  if (blur && Platform.OS === 'ios') {
    return (
      <>
        <BlurView intensity={intensity} pointerEvents="none" style={StyleSheet.absoluteFill} tint="dark" />
        <Sheen strength={strength} />
      </>
    )
  }

  const canAndroidBlur = blur && Platform.OS === 'android' && blurTarget != null

  return (
    <>
      {canAndroidBlur ? (
        <BlurView
          blurMethod="dimezisBlurViewSdk31Plus"
          blurReductionFactor={16}
          blurTarget={blurTarget ?? undefined}
          intensity={intensity}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          tint="dark"
        />
      ) : null}
      <Sheen strength={strength} />
    </>
  )
}

/** Crisp dark obsidian card surface (or Liquid Glass on iOS 26+ when `blur` is explicitly enabled). */
export function GlassSurface({
  blur = false,
  blurTarget,
  borderColor = glass.edgeSubtle,
  children,
  fallbackFill = glass.fillCard,
  glassEffectStyle = 'regular',
  intensity = 42,
  interactive = false,
  radius = 24,
  shadow = glass.shadow,
  strength = 0.08,
  style,
  tintColor,
}: {
  blur?: boolean
  blurTarget?: RefObject<ComponentRef<typeof View> | null> | null
  borderColor?: string
  children?: ReactNode
  fallbackFill?: string
  glassEffectStyle?: Exclude<GlassStyle, 'none'>
  intensity?: number
  interactive?: boolean
  radius?: number
  shadow?: ViewStyle | null
  strength?: number
  style?: StyleProp<ViewStyle>
  tintColor?: ColorValue
}) {
  const mod = blur && hasNativeLiquidGlass() ? getExpoGlassModule() : null

  if (mod) {
    const NativeGlassView = mod.GlassView
    const flat = StyleSheet.flatten(style) ?? {}
    const { backgroundColor: _bg, borderColor: _bc, borderWidth: _bw, ...layoutStyle } = flat
    return (
      <NativeGlassView
        colorScheme="dark"
        glassEffectStyle={glassEffectStyle}
        isInteractive={interactive}
        style={[{ borderRadius: radius, overflow: 'hidden' }, shadow, layoutStyle]}
        tintColor={tintColor ?? (glassEffectStyle === 'clear' ? glass.iosClearTint : glass.iosRegularTint)}
      >
        {children}
      </NativeGlassView>
    )
  }

  return (
    <View
      style={[
        {
          backgroundColor: fallbackFill,
          borderColor,
          borderRadius: radius,
          borderWidth: 1,
          overflow: 'hidden',
        },
        shadow,
        style,
      ]}
    >
      <GlassFill
        blur={blur}
        blurTarget={blurTarget}
        glassEffectStyle={glassEffectStyle}
        intensity={intensity}
        interactive={interactive}
        strength={strength}
        tintColor={tintColor}
      />
      {children}
    </View>
  )
}

export const GlassView = GlassSurface

/** Pure deep-black `#08090B` canvas with only a whisper-soft green tint at the top edge (zero grey haze). */
export const AppBackdrop = memo(function AppBackdrop({ overlay = false }: { overlay?: boolean }) {
  return (
    <View pointerEvents="none" renderToHardwareTextureAndroid style={StyleSheet.absoluteFill}>
      <Svg height="100%" preserveAspectRatio="none" viewBox="0 0 100 100" width="100%">
        <Defs>
          <RadialGradient cx="20%" cy="2%" id="mintHint" rx="52%" ry="24%">
            <Stop offset="0" stopColor="#61EE81" stopOpacity={0.07} />
            <Stop offset="1" stopColor="#08090B" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        {overlay ? null : <Rect fill={colors.bg} height="100" width="100" x="0" y="0" />}
        <Rect fill="url(#mintHint)" height="45" width="100" x="0" y="0" />
      </Svg>
    </View>
  )
})
