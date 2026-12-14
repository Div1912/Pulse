import { Stack, useLocalSearchParams } from 'expo-router'

import { PredictFeatureEvent } from '@/features/predict/predict-feature-event'

export default function PredictEventRoute() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <PredictFeatureEvent id={id} />
    </>
  )
}
