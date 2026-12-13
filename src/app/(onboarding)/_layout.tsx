import { Stack } from 'expo-router/stack'

import { colors } from '@/shared/tokens'

export default function OnboardingLayout() {
  return (
    <Stack
      screenOptions={{
        animation: 'slide_from_right',
        contentStyle: { backgroundColor: colors.bg },
        gestureEnabled: true,
        headerShown: false,
      }}
    />
  )
}
