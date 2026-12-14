import { Redirect } from 'expo-router'

import { ROUTES } from '@/shared/routes'

// Legacy template routes disabled so nobody lands on the raw template wallet/sign-in test screens.
export default function DevLayout() {
  return <Redirect href={ROUTES.discover} />
}
