import { Stack, useLocalSearchParams } from 'expo-router'

import { SwapFeatureReview } from '@/features/swap/swap-feature-review'

export default function ReviewRoute() {
  const { amount, mint, symbol } = useLocalSearchParams<{ amount: string; mint: string; symbol: string }>()
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
      <SwapFeatureReview amountUsd={Number(amount)} mint={mint} side="buy" symbol={symbol} />
    </>
  )
}
