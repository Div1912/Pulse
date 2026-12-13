import type { StyleProp, ViewStyle } from 'react-native'

import { colors, text } from '@/shared/tokens'
import { GlassButton } from '@/shared/ui/glass-button'

type ButtonProps = {
  disabled?: boolean
  label: string
  loading?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
}

/** Accent glass pill, 54 high — the one main action on a screen. */
export function PrimaryButton({ disabled, label, loading, onPress, style }: ButtonProps) {
  return (
    <GlassButton
      disabled={disabled}
      label={label}
      loading={loading}
      onPress={onPress}
      style={style}
      variant="primary"
    />
  )
}

/** Frosted glass companion to the main action. */
export function SecondaryButton({ disabled, label, onPress, style }: Omit<ButtonProps, 'loading'>) {
  return <GlassButton disabled={disabled} label={label} onPress={onPress} style={style} variant="secondary" />
}

/** Quiet frosted pill action (Skip, Look around first, Use a different wallet). */
export function TextButton({ disabled, label, onPress, style }: Omit<ButtonProps, 'loading'>) {
  return (
    <GlassButton
      disabled={disabled}
      label={label}
      labelStyle={[text.label, { color: colors.textMuted, fontSize: 15 }]}
      onPress={onPress}
      style={style}
      variant="ghost"
    />
  )
}
