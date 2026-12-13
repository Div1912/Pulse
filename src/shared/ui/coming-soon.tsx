import { useStore } from '@nanostores/react'
import { Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { Screen } from '@/shared/ui/screen'

/** Placeholder body for a tab whose screen is built later (docs/IMPLEMENTATION.md P4). */
export function ComingSoon({ blurb, title }: { blurb: string; title: string }) {
  const session = useStore($session)
  return (
    <Screen tabbed>
      <AppHeader connected={session !== null} />
      <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
        <Text style={[text.title, { color: colors.text }]}>{title}</Text>
        <Text style={[text.body, { color: colors.textMuted }]}>{blurb}</Text>
      </View>
    </Screen>
  )
}
