import { Stack } from 'expo-router'

import { LookupFeatureWallet } from '@/features/lookup/lookup-feature-wallet'

export default function LookupRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <LookupFeatureWallet />
    </>
  )
}
