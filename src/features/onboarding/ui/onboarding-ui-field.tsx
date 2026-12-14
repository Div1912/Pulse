import { TextInput, type TextInputProps } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'

/** One text box in the onboarding style (used for passphrases and recovery words). */
export function Field(props: TextInputProps & { label: string }) {
  const { label, style, ...rest } = props
  return (
    <TextInput
      accessibilityLabel={label}
      autoCapitalize="none"
      autoCorrect={false}
      placeholderTextColor={colors.textFaint}
      style={[
        text.body,
        {
          backgroundColor: colors.surface2,
          borderRadius: radius.button,
          color: colors.text,
          height: 52,
          paddingHorizontal: 16,
        },
        style,
      ]}
      {...rest}
    />
  )
}
