import { Stack, useLocalSearchParams } from 'expo-router'

import { SwapFeatureReview } from '@/features/swap/swap-feature-review'

const PERCENTS = [25, 50, 75, 100]

/** S9 Sell sheet. Opened from the token screen, the portfolio and alert buttons with a share pre-selected. */
export default function SellRoute() {
  const { mint, percent, symbol, toMint, toSymbol } = useLocalSearchParams<{
    mint: string
    percent?: string
    symbol: string
    toMint?: string
    toSymbol?: string
  }>()
  const initial = PERCENTS.includes(Number(percent)) ? Number(percent) : 50
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
      <SwapFeatureReview
        mint={mint}
        percent={initial}
        receiveMint={toMint}
        receiveSymbol={toSymbol}
        side="sell"
        symbol={symbol}
      />
    </>
  )
}
