import { Stack } from 'expo-router'

import { OrdersFeature } from '@/features/orders/orders-feature'

export default function OrdersRoute() {
  return (
    <>
      <Stack.Screen options={{ animation: 'slide_from_right' }} />
      <OrdersFeature />
    </>
  )
}
