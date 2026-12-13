import { Stack } from 'expo-router'

import { PredictFeatureHub } from '@/features/predict/predict-feature-hub'

export default function PredictHubRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <PredictFeatureHub />
    </>
  )
}
