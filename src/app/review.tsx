import { Stack, useLocalSearchParams } from 'expo-router'

import { SwapFeatureReview } from '@/features/swap/swap-feature-review'

export default function ReviewRoute() {
  const { amount, mint, payMint, payPercent, paySymbol, sl, symbol, tp } = useLocalSearchParams<{
    amount: string
    mint: string
    payMint?: string
    payPercent?: string
    paySymbol?: string
    sl?: string
    symbol: string
    tp?: string
  }>()
  const initialTpPct = tp ? Number(tp) : undefined
  const initialSlPct = sl ? Number(sl) : undefined
  const parsedPercent = payPercent ? Number(payPercent) : undefined
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
      <SwapFeatureReview
        amountUsd={Number(amount)}
        initialSlPct={Number.isFinite(initialSlPct) ? initialSlPct : undefined}
        initialTpPct={Number.isFinite(initialTpPct) ? initialTpPct : undefined}
        mint={mint}
        payMint={payMint}
        payPercent={parsedPercent && Number.isInteger(parsedPercent) ? parsedPercent : undefined}
        paySymbol={paySymbol}
        side="buy"
        symbol={symbol}
      />
    </>
  )
}
