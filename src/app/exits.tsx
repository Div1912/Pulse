import { Stack, useLocalSearchParams } from 'expo-router'

import { ExitsFeatureEditor } from '@/features/exits/exits-feature-editor'

export default function ExitsRoute() {
  const { mint, symbol } = useLocalSearchParams<{ mint: string; symbol?: string }>()
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <ExitsFeatureEditor mint={mint} symbol={symbol ?? 'token'} />
    </>
  )
}
