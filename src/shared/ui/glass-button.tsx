import type { GlassStyle } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { Platform, Text, type ColorValue, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { glass, GlassFill, hasNativeLiquidGlass } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'

export type GlassButtonVariant = 'primary' | 'secondary' | 'ghost' | 'icon' | 'pill'

export type GlassButtonProps = {
  accessibilityLabel?: string
  blur?: boolean
  children?: ReactNode
  disabled?: boolean
  glassEffectStyle?: Exclude<GlassStyle, 'none'>
  haptic?: boolean
  icon?: ReactNode
  intensity?: number
  interactive?: boolean
  label?: string
  labelStyle?: StyleProp<TextStyle>
  loading?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
  tintColor?: ColorValue
  variant?: GlassButtonVariant
  wrapperStyle?: StyleProp<ViewStyle>
}

const VARIANT_STYLES: Record<
  GlassButtonVariant,
  {
    backgroundColor: string
    borderColor: string
    borderRadius: number
    effectStyle: Exclude<GlassStyle, 'none'>
    height: number
    iosTint: string
    shadow: ViewStyle | null
    sheen: number
    textColor: string
  }
> = {
  ghost: {
    backgroundColor: glass.fillQuiet,
    borderColor: glass.edgeSubtle,
    borderRadius: radius.pill,
    effectStyle: 'clear',
    height: 44,
    iosTint: glass.iosClearTint,
    shadow: null,
    sheen: 0.16,
    textColor: colors.textMuted,
  },
  icon: {
    backgroundColor: glass.fill,
    borderColor: glass.edge,
    borderRadius: 24,
    effectStyle: 'regular',
    height: 44,
    iosTint: glass.iosRegularTint,
    shadow: glass.shadow,
    sheen: 0.24,
    textColor: colors.text,
  },
  pill: {
    backgroundColor: glass.fill,
    borderColor: glass.edge,
    borderRadius: radius.pill,
    effectStyle: 'regular',
    height: 44,
    iosTint: glass.iosRegularTint,
    shadow: glass.shadow,
    sheen: 0.24,
    textColor: colors.text,
  },
  primary: {
    backgroundColor: glass.accentFill,
    borderColor: glass.accentEdge,
    borderRadius: 28,
    effectStyle: 'regular',
    height: 54,
    iosTint: glass.iosAccentTint,
    shadow: glass.accentGlow,
    sheen: 0.34,
    textColor: colors.accentInk,
  },
  secondary: {
    backgroundColor: glass.fill,
    borderColor: glass.edge,
    borderRadius: 28,
    effectStyle: 'regular',
    height: 54,
    iosTint: glass.iosRegularTint,
    shadow: glass.shadow,
    sheen: 0.26,
    textColor: colors.text,
  },
}

/**
 * Reusable official Liquid Glass / Frosted Glass button.
 */
export function GlassButton({
  accessibilityLabel,
  blur = true,
  children,
  disabled,
  glassEffectStyle,
  haptic = true,
  icon,
  intensity = 58,
  interactive = true,
  label,
  labelStyle,
  loading,
  onPress,
  style,
  tintColor,
  variant = 'secondary',
  wrapperStyle,
}: GlassButtonProps) {
  const token = VARIANT_STYLES[variant]
  const inactive = disabled || loading
  const nativeLiquid = blur && hasNativeLiquidGlass()
  // Android skips per-button framebuffer blurs to maintain 60-120fps scrolling (floating bars handle live blur).
  const shouldBlur = nativeLiquid ? true : Platform.OS === 'ios' && blur && variant !== 'primary'

  return (
    <AppPressable
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={inactive}
      haptic={haptic}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          backgroundColor: nativeLiquid ? 'transparent' : token.backgroundColor,
          borderColor: nativeLiquid ? 'transparent' : token.borderColor,
          borderRadius: token.borderRadius,
          borderWidth: nativeLiquid ? 0 : 1,
          flexDirection: 'row',
          gap: 8,
          height: token.height,
          justifyContent: 'center',
          opacity: disabled && !loading ? 0.42 : 1,
          overflow: 'hidden',
          paddingHorizontal: variant === 'icon' ? 0 : 18,
          width: variant === 'icon' ? token.height : undefined,
        },
        token.shadow,
        style,
      ]}
      wrapperStyle={wrapperStyle}
    >
      <GlassFill
        blur={shouldBlur}
        glassEffectStyle={glassEffectStyle ?? token.effectStyle}
        intensity={intensity}
        interactive={interactive && !inactive}
        strength={token.sheen}
        tintColor={tintColor ?? token.iosTint}
      />
      {loading ? (
        <PulseLoader color={token.textColor} size="small" />
      ) : children ? (
        children
      ) : (
        <>
          {icon}
          {label ? <Text style={[text.button, { color: token.textColor }, labelStyle]}>{label}</Text> : null}
        </>
      )}
    </AppPressable>
  )
}

/** Dedicated circular/rounded Liquid Glass icon button. */
export function GlassIconButton({
  accessibilityLabel,
  glassEffectStyle = 'regular',
  icon,
  onPress,
  size = 44,
  style,
}: {
  accessibilityLabel: string
  glassEffectStyle?: Exclude<GlassStyle, 'none'>
  icon: ReactNode
  onPress: () => void
  size?: number
  style?: StyleProp<ViewStyle>
}) {
  return (
    <GlassButton
      accessibilityLabel={accessibilityLabel}
      glassEffectStyle={glassEffectStyle}
      icon={icon}
      onPress={onPress}
      style={[{ borderRadius: size / 2, height: size, width: size }, style]}
      variant="icon"
    />
  )
}
