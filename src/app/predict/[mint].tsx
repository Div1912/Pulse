import { Stack, useLocalSearchParams } from 'expo-router'

import { PredictFeatureScreen } from '@/features/predict/predict-feature-screen'

export default function PredictRoute() {
  const { mint, symbol } = useLocalSearchParams<{ mint: string; symbol?: string }>()
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <PredictFeatureScreen mint={mint} symbol={symbol ?? 'token'} />
    </>
  )
}
