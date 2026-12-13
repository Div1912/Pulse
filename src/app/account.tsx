import { Stack } from 'expo-router'

import { AccountFeatureSheet } from '@/features/account/account-feature-sheet'

export default function AccountRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_bottom' }} />
      <AccountFeatureSheet />
    </>
  )
}
