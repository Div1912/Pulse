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
import { colors, fonts, text } from '@/shared/tokens'
import { AnimatedHeaderBg } from '@/shared/ui/animated-header-bg'
import { AppHeader } from '@/shared/ui/app-header'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { FloatingActions } from '@/shared/ui/floating-actions'
import { Screen } from '@/shared/ui/screen'

const PORTFOLIO_HEADER_IMG = require('../../../assets/images/portfolio-header.jpg') as number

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
      <AnimatedHeaderBg
        accentColor="#FF5A26"
        aspectRatio={1.52}
        contentPosition={{ left: '54%', top: '18%' }}
        driftRange={5}
        glowCenter={{ cx: '54%', cy: '48%' }}
        idPrefix="portfolio"
        scaleRange={[1.01, 1.05]}
        source={PORTFOLIO_HEADER_IMG}
        topScrimOpacity={0.48}
      />
      <AppHeader connected={wallet !== null} />
      <PracticeBanner />
      <View style={{ gap: 2, paddingBottom: 6, paddingHorizontal: 2, paddingTop: 2 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <View style={{ backgroundColor: '#FF5A26', borderRadius: 3, height: 6, width: 6 }} />
          <Text
            style={{
              color: '#FF8A5B',
              fontFamily: fonts.bold,
              fontSize: 10,
              letterSpacing: 1.4,
              textTransform: 'uppercase',
            }}
          >
            {wallet === null ? 'SOLANA PORTFOLIO' : practice ? 'PRACTICE VAULT' : 'PORTFOLIO · LIVE'}
          </Text>
        </View>
        <Text style={[text.title, { color: colors.text, fontSize: 22, lineHeight: 28 }]}>Own your edge</Text>
      </View>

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
