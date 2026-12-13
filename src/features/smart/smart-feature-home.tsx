import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Text } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { SmartMoneyContent } from '@/features/smart/smart-feature-content'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { Screen } from '@/shared/ui/screen'

/** T3 Smart Money tab. */
export function SmartFeatureHome() {
  const router = useRouter()
  const session = useStore($session)

  return (
    <Screen tabbed>
      <AppHeader connected={session !== null} onWalletPress={session ? undefined : () => router.push(ROUTES.connect)} />
      <Text style={[text.title, { color: colors.text, paddingTop: 4 }]}>Smart money</Text>
      <SmartMoneyContent />
    </Screen>
  )
}
