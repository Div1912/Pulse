import { Stack } from 'expo-router'

import { PredictFeatureLeaderboard } from '@/features/predict/predict-feature-leaderboard'

export default function PredictLeaderboardRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <PredictFeatureLeaderboard />
    </>
  )
}
