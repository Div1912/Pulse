import { Stack } from 'expo-router'

import { ExploreFeature } from '@/features/feed/explore-feature'

export default function ExploreRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ExploreFeature />
    </>
  )
}
