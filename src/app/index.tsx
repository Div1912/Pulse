import { useStore } from '@nanostores/react'
import { Redirect } from 'expo-router'

import { $bootTarget } from '@/features/auth/use-boot'

/** Boot gate: the splash decides where to go (see use-boot.ts), this just redirects. */
export default function Index() {
  const target = useStore($bootTarget)
  return target ? <Redirect href={target} /> : null
}
