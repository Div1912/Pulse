import { Stack } from 'expo-router'

import { ShareFeatureCard } from '@/features/share/share-feature-card'

export default function ShareRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ShareFeatureCard />
    </>
  )
}
