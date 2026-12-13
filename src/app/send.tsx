import { Stack } from 'expo-router'

import { SendFeature } from '@/features/send/send-feature'

export default function SendRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <SendFeature />
    </>
  )
}
