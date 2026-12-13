import { Stack } from 'expo-router'

import { HistoryFeature } from '@/features/history/history-feature'

export default function HistoryRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <HistoryFeature />
    </>
  )
}
