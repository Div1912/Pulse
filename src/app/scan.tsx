import { Stack } from 'expo-router'

import { ScanFeature } from '@/features/pay/scan-feature'

export default function ScanRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ScanFeature />
    </>
  )
}
