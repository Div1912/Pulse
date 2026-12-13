import { Stack } from 'expo-router/stack'

import { colors } from '@/shared/tokens'

// Becomes the frosted bottom nav (Discover · Smart Money · Portfolio · Alerts) when the feed is built.
export default function TabsLayout() {
  return (
    <Stack screenOptions={{ animation: 'fade', contentStyle: { backgroundColor: colors.bg }, headerShown: false }} />
  )
}
