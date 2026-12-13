import { Stack } from 'expo-router'

import { ReceiveFeature } from '@/features/pay/receive-feature'

export default function ReceiveRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ReceiveFeature />
    </>
  )
}
