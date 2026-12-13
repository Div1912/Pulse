import { Stack } from 'expo-router'

import { ShadowFeature } from '@/features/shadow/shadow-feature'

export default function ShadowRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ShadowFeature />
    </>
  )
}
