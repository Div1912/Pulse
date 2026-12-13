import { Stack, useLocalSearchParams } from 'expo-router'

import { TokenFeatureDetail } from '@/features/token/token-feature-detail'

export default function TokenRoute() {
  const { mint } = useLocalSearchParams<{ mint: string }>()
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <TokenFeatureDetail mint={mint} />
    </>
  )
}
