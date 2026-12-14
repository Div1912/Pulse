import type { ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'

import { colors, text } from '@/shared/tokens'
import { GlassButton } from '@/shared/ui/glass-button'

type ButtonProps = {
  disabled?: boolean
  icon?: ReactNode
  label: string
  loading?: boolean
  onPress: () => void
  style?: StyleProp<ViewStyle>
  wrapperStyle?: StyleProp<ViewStyle>
}

/** Accent glass pill, 54 high — the one main action on a screen. */
export function PrimaryButton({ disabled, icon, label, loading, onPress, style, wrapperStyle }: ButtonProps) {
  return (
    <GlassButton
      disabled={disabled}
      icon={icon}
      label={label}
      loading={loading}
      onPress={onPress}
      style={style}
      variant="primary"
      wrapperStyle={wrapperStyle}
    />
  )
}

/** Frosted glass companion to the main action. */
export function SecondaryButton({ disabled, icon, label, onPress, style, wrapperStyle }: Omit<ButtonProps, 'loading'>) {
  return (
    <GlassButton
      disabled={disabled}
      icon={icon}
      label={label}
      onPress={onPress}
      style={style}
      variant="secondary"
      wrapperStyle={wrapperStyle}
    />
  )
}

/** Quiet frosted pill action (Skip, Look around first, Use a different wallet). */
export function TextButton({ disabled, icon, label, onPress, style, wrapperStyle }: Omit<ButtonProps, 'loading'>) {
  return (
    <GlassButton
      disabled={disabled}
      icon={icon}
      label={label}
      labelStyle={[text.label, { color: colors.textMuted, fontSize: 15 }]}
      onPress={onPress}
      style={style}
      variant="ghost"
      wrapperStyle={wrapperStyle}
    />
  )
}
