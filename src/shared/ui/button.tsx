import { ActivityIndicator, Text, type StyleProp, type ViewStyle } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { GLASS_EDGE, GLASS_FILL, GlassFill } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

type ButtonProps = {
  disabled?: boolean
  label: string
  loading?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
}

/** Accent fill, 52 high, radius 16 — the one main action on a screen. */
export function PrimaryButton({ disabled, label, loading, onPress, style }: ButtonProps) {
  const inactive = disabled || loading
  return (
    <AppPressable
      accessibilityLabel={label}
      disabled={inactive}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          backgroundColor: colors.accent,
          borderColor: 'rgba(255,255,255,0.35)',
          borderRadius: radius.button,
          borderWidth: 1,
          height: 52,
          justifyContent: 'center',
          opacity: disabled && !loading ? 0.4 : 1,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <GlassFill strength={0.38} />
      {loading ? (
        <ActivityIndicator color={colors.accentInk} />
      ) : (
        <Text style={[text.button, { color: colors.accentInk }]}>{label}</Text>
      )}
    </AppPressable>
  )
}

/** Outlined companion to the main action, same size (e.g. "Alert me" next to "Copy $20"). */
export function SecondaryButton({ disabled, label, onPress, style }: Omit<ButtonProps, 'loading'>) {
  return (
    <AppPressable
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          alignItems: 'center',
          backgroundColor: GLASS_FILL,
          borderColor: GLASS_EDGE,
          borderRadius: radius.button,
          borderWidth: 1,
          height: 52,
          justifyContent: 'center',
          opacity: disabled ? 0.4 : 1,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      <GlassFill />
      <Text style={[text.button, { color: colors.text }]}>{label}</Text>
    </AppPressable>
  )
}

/** Quiet text-only action (Skip, Look around first, Use a different wallet). */
export function TextButton({ disabled, label, onPress, style }: Omit<ButtonProps, 'loading'>) {
  return (
    <AppPressable
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={[{ alignItems: 'center', height: 48, justifyContent: 'center', opacity: disabled ? 0.4 : 1 }, style]}
    >
      <Text style={[text.label, { color: colors.textMuted, fontSize: 15 }]}>{label}</Text>
    </AppPressable>
  )
}
