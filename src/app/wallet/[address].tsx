import { Stack, useLocalSearchParams } from 'expo-router'

import { SmartFeatureProfile } from '@/features/smart/smart-feature-profile'

export default function WalletRoute() {
  const { address } = useLocalSearchParams<{ address: string }>()
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <SmartFeatureProfile address={address} />
    </>
  )
}
