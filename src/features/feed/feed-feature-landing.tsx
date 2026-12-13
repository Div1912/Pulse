import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'

import { $session, clearSession, updatePrefs } from '@/features/auth/session-store'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { TextButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

/**
 * Temporary landing for P4 steps 1–4 (onboarding + sign-in). Replaced by the real Discover feed in step 6
 * (docs/IMPLEMENTATION.md P4). The Sign out button moves into the account sheet (S14).
 */
export function FeedFeatureLanding() {
  const router = useRouter()
  const session = useStore($session)
  const { disconnect } = useMobileWallet()
  const signedIn = session !== null

  async function signOut() {
    await clearSession()
    updatePrefs({ guest: false })
    try {
      await disconnect()
    } catch {
      // wallet already disconnected
    }
    router.replace(ROUTES.connect)
  }

  return (
    <Screen tabbed>
      <AppHeader connected={signedIn} onWalletPress={signedIn ? undefined : () => router.push(ROUTES.connect)} />
      <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
        <Text style={[text.title, { color: colors.text }]}>{signedIn ? "You're in." : "You're looking around."}</Text>
        <Text style={[text.body, { color: colors.textMuted }]}>
          The live Discover feed is the next screen to be built.
        </Text>
      </View>
      {signedIn ? <TextButton label="Sign out" onPress={() => void signOut()} /> : null}
    </Screen>
  )
}
