import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Search, Share2 } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { PortfolioView } from '@/features/portfolio/portfolio-feature-view'
import { PracticeBanner } from '@/features/practice/practice-banner'
import { PracticePortfolio } from '@/features/practice/practice-portfolio'
import { usePracticeActive } from '@/features/practice/use-practice'
import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { FloatingActions } from '@/shared/ui/floating-actions'
import { Screen } from '@/shared/ui/screen'

/** T4 Portfolio. Own wallet when signed in; guests get Connect and the read-only lookup (S15). */
export function PortfolioFeatureHome() {
  const router = useRouter()
  const wallet = useStore($session)?.user.wallet ?? null
  const practice = usePracticeActive()

  return (
    <Screen
      floating={
        wallet !== null && !practice ? (
          <FloatingActions
            primary={{
              icon: <Share2 color={colors.accentInk} size={17} strokeWidth={2.1} />,
              label: 'Share card',
              onPress: () => router.push(ROUTES.share),
            }}
            secondary={{
              icon: <Search color={colors.text} size={17} strokeWidth={2} />,
              label: 'Look up',
              onPress: () => router.push(ROUTES.lookup),
            }}
          />
        ) : undefined
      }
      tabbed
    >
      <AppHeader connected={wallet !== null} />
      <PracticeBanner />

      {wallet === null ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
          <Text style={[text.title, { color: colors.text, textAlign: 'center' }]}>See your holdings</Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            Sign in to see what you hold and how your portfolio moved today.
          </Text>
          <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
            <PrimaryButton label="Sign up or sign in" onPress={() => router.push(ROUTES.start)} />
          </View>
          <TextButton label="Look up any wallet" onPress={() => router.push(ROUTES.lookup)} />
        </View>
      ) : practice ? (
        <View style={{ flex: 1 }}>
          <PracticePortfolio />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <PortfolioView address={wallet} />
        </View>
      )}
    </Screen>
  )
}
