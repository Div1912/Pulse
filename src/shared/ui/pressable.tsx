import * as Haptics from 'expo-haptics'
import type { PropsWithChildren } from 'react'
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated'

import { PRESS_SCALE, SPRING } from '@/shared/motion'

function animateTo(value: SharedValue<number>, to: number) {
  value.value = withSpring(to, SPRING)
}

type Props = PropsWithChildren<
  Omit<PressableProps, 'style' | 'children'> & {
    haptic?: boolean
    style?: StyleProp<ViewStyle>
    wrapperStyle?: StyleProp<ViewStyle>
  }
>

/** Every tappable in Pulse: gentle 0.98 scale on press + a light selection haptic (UI Constitution §3). */
export function AppPressable({
  children,
  disabled,
  haptic = true,
  onPressIn,
  onPressOut,
  style,
  wrapperStyle,
  ...rest
}: Props) {
  const scale = useSharedValue(1)
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPressIn={(event) => {
        animateTo(scale, PRESS_SCALE)
        if (haptic) void Haptics.selectionAsync()
        onPressIn?.(event)
      }}
      onPressOut={(event) => {
        animateTo(scale, 1)
        onPressOut?.(event)
      }}
      style={wrapperStyle}
      unstable_pressDelay={65}
      {...rest}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  )
}
