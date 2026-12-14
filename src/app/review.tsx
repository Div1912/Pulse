import { Stack, useLocalSearchParams } from 'expo-router'

import { SwapFeatureReview } from '@/features/swap/swap-feature-review'

export default function ReviewRoute() {
  const { amount, mint, sl, symbol, tp } = useLocalSearchParams<{
    amount: string
    mint: string
    sl?: string
    symbol: string
    tp?: string
  }>()
  const initialTpPct = tp ? Number(tp) : undefined
  const initialSlPct = sl ? Number(sl) : undefined
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
      <SwapFeatureReview
        amountUsd={Number(amount)}
        initialSlPct={Number.isFinite(initialSlPct) ? initialSlPct : undefined}
        initialTpPct={Number.isFinite(initialTpPct) ? initialTpPct : undefined}
        mint={mint}
        side="buy"
        symbol={symbol}
      />
    </>
  )
}
