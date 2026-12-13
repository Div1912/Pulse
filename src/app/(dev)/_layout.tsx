import { Redirect } from 'expo-router'
import { Stack } from 'expo-router/stack'

import { ROUTES } from '@/shared/routes'

// Template screens kept for testing wallet signing. A release build never shows them: it sends anyone who lands
// here to Discover.
export default function DevLayout() {
  if (!__DEV__) return <Redirect href={ROUTES.discover} />
  return <Stack screenOptions={{ headerShown: false }} />
}
