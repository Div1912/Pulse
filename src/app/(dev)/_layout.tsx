import { Stack } from 'expo-router/stack'

// Template screens kept for testing wallet signing (removed before release, docs/IMPLEMENTATION.md P10).
export default function DevLayout() {
  return <Stack screenOptions={{ headerShown: false }} />
}
