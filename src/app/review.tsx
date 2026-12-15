import { Stack, useLocalSearchParams } from 'expo-router'

import { SwapFeatureReview } from '@/features/swap/swap-feature-review'

export default function ReviewRoute() {
  const { amount, lensJournalId, mint, noExits, payMint, payPercent, paySymbol, sl, slPrice, symbol, tp, tpPrice } =
    useLocalSearchParams<{
      amount: string
      lensJournalId?: string
      mint: string
      noExits?: string
      payMint?: string
      payPercent?: string
      paySymbol?: string
      sl?: string
      slPrice?: string
      symbol: string
      tp?: string
      tpPrice?: string
    }>()
  const initialTpPct = tp ? Number(tp) : undefined
  const initialSlPct = sl ? Number(sl) : undefined
  const exactTpPrice = tpPrice ? Number(tpPrice) : undefined
  const exactSlPrice = slPrice ? Number(slPrice) : undefined
  const parsedPercent = payPercent ? Number(payPercent) : undefined
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom', gestureEnabled: false }} />
      <SwapFeatureReview
        amountUsd={Number(amount)}
        exactSlPrice={exactSlPrice && Number.isFinite(exactSlPrice) && exactSlPrice > 0 ? exactSlPrice : undefined}
        exactTpPrice={exactTpPrice && Number.isFinite(exactTpPrice) && exactTpPrice > 0 ? exactTpPrice : undefined}
        initialSlPct={Number.isFinite(initialSlPct) ? initialSlPct : undefined}
        initialTpPct={Number.isFinite(initialTpPct) ? initialTpPct : undefined}
        lensJournalId={lensJournalId}
        mint={mint}
        noExits={noExits === '1'}
        payMint={payMint}
        payPercent={parsedPercent && Number.isInteger(parsedPercent) ? parsedPercent : undefined}
        paySymbol={paySymbol}
        side="buy"
        symbol={symbol}
      />
    </>
  )
}
