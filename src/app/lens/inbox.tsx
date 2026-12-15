import { Stack } from 'expo-router'

import { LensInboxFeature } from '@/features/lens/lens-inbox-feature'

export default function LensInboxRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <LensInboxFeature />
    </>
  )
}
