import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { ArrowRight } from 'lucide-react-native'
import { useRef } from 'react'
import { StyleSheet, Text, useWindowDimensions, View, type FlatList } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'

import { afterSignIn } from '@/features/auth/next-step'
import { $session, updatePrefs } from '@/features/auth/session-store'
import { OnboardingVideoVisual, type OnboardingClipId } from '@/features/onboarding/ui/onboarding-ui-video'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { Screen } from '@/shared/ui/screen'

type Slide = { badge: string; body: string; clipId: OnboardingClipId; id: string; title: string }

const slides: readonly Slide[] = [
  {
    badge: 'LIVE SOLANA FEED',
    body: 'Live Solana tokens with clear risk checks before every swap.',
    clipId: 'markets',
    id: 'markets',
    title: 'Explore Solana markets',
  },
  {
    badge: 'ATOMIC EXECUTION',
    body: 'Go Long one asset and Short another in a single atomic Phoenix transaction.',
    clipId: 'versus',
    id: 'versus',
    title: 'Atomic pair trades',
  },
  {
    badge: 'AUTOMATED ORDERS',
    body: 'Attach take profit, stop loss, or trailing alerts to any token you hold.',
    clipId: 'exits',
    id: 'exits',
    title: 'Automated exits',
  },
  {
    badge: 'SEED VAULT READY',
    body: 'Connect Seeker Seed Vault or any Solana Mobile wallet. You sign every tx.',
    clipId: 'wallet',
    id: 'wallet',
    title: 'Your keys, your wallet',
  },
]

const AnimatedFlatList = Animated.FlatList<Slide>

function SlideView({
  index,
  scrollX,
  slide,
  visualHeight,
  width,
}: {
  index: number
  scrollX: SharedValue<number>
  slide: Slide
  visualHeight: number
  width: number
}) {
  const visualStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      opacity: interpolate(scrollX.value, input, [0.15, 1, 0.15], Extrapolation.CLAMP),
      transform: [{ scale: interpolate(scrollX.value, input, [0.95, 1, 0.95], Extrapolation.CLAMP) }],
    }
  })

  const textStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(scrollX.value, input, [width * 0.08, 0, -width * 0.08], Extrapolation.CLAMP) },
      ],
    }
  })

  return (
    <View style={{ flex: 1, justifyContent: 'space-between', width }}>
      <Animated.View style={[{ height: visualHeight, justifyContent: 'center', width }, visualStyle]}>
        <OnboardingVideoVisual clipId={slide.clipId} height={visualHeight} width={width} />
      </Animated.View>
      <Animated.View
        style={[
          {
            alignItems: 'center',
            gap: 10,
            marginTop: -22,
            paddingBottom: 18,
            paddingHorizontal: 28,
          },
          textStyle,
        ]}
      >
        <View
          style={{
            alignItems: 'center',
            backgroundColor: colors.accentTint,
            borderColor: 'rgba(97,238,129,0.22)',
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 6,
            paddingHorizontal: 11,
            paddingVertical: 4,
          }}
        >
          <View style={{ backgroundColor: colors.accent, borderRadius: 3, height: 6, width: 6 }} />
          <Text style={[text.micro, { color: colors.accent, fontFamily: fonts.semibold, letterSpacing: 1.1 }]}>
            {slide.badge}
          </Text>
        </View>
        <Text
          style={{
            color: colors.text,
            fontFamily: fonts.bold,
            fontSize: 30,
            letterSpacing: -0.7,
            lineHeight: 35,
            textAlign: 'center',
          }}
        >
          {slide.title}
        </Text>
        <Text
          style={{
            color: colors.textMuted,
            fontFamily: fonts.regular,
            fontSize: 15,
            lineHeight: 22,
            maxWidth: 320,
            textAlign: 'center',
          }}
        >
          {slide.body}
        </Text>
      </Animated.View>
    </View>
  )
}

function StepDot({ index, scrollX, width }: { index: number; scrollX: SharedValue<number>; width: number }) {
  const pillStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      backgroundColor: interpolateColor(scrollX.value, input, [
        'rgba(255,255,255,0.18)',
        colors.accent,
        'rgba(255,255,255,0.18)',
      ]),
      width: interpolate(scrollX.value, input, [6, 24, 6], Extrapolation.CLAMP),
    }
  })
  return <Animated.View style={[{ borderRadius: 3, height: 5 }, pillStyle]} />
}

export function OnboardingFeatureWelcome() {
  const router = useRouter()
  const session = useStore($session)
  const { height, width } = useWindowDimensions()
  const listRef = useRef<FlatList<Slide>>(null)
  const scrollX = useSharedValue(0)
  const visualHeight = Math.round(Math.min(540, Math.max(360, height * 0.6)))

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x
    },
  })

  if (session) return <Redirect href={afterSignIn(session)} />

  function getStarted() {
    updatePrefs({ onboardingDone: true })
    router.push(ROUTES.start)
  }

  function lookAround() {
    updatePrefs({ guest: true, onboardingDone: true })
    router.replace(ROUTES.discover)
  }

  return (
    <Screen glowOnTop style={{ paddingHorizontal: 0 }}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          height: 46,
          justifyContent: 'space-between',
          paddingHorizontal: 20,
        }}
      >
        <PulseMark size={24} />
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center' },
          ]}
        >
          {slides.map((slide, i) => (
            <StepDot index={i} key={slide.id} scrollX={scrollX} width={width} />
          ))}
        </View>
        <AppPressable
          accessibilityLabel="Skip onboarding"
          onPress={getStarted}
          style={{
            backgroundColor: 'rgba(255,255,255,0.05)',
            borderColor: 'rgba(255,255,255,0.1)',
            borderRadius: radius.pill,
            borderWidth: 1,
            marginRight: __DEV__ ? 48 : 0,
            paddingHorizontal: 14,
            paddingVertical: 6,
          }}
        >
          <Text style={[text.caption, { color: colors.text, fontFamily: fonts.semibold }]}>Skip</Text>
        </AppPressable>
      </View>

      <AnimatedFlatList
        bounces={false}
        data={slides as Slide[]}
        getItemLayout={(_, i) => ({ index: i, length: width, offset: width * i })}
        horizontal
        keyExtractor={(slide) => slide.id}
        onScroll={onScroll}
        pagingEnabled
        ref={listRef}
        renderItem={({ item, index: i }) => (
          <SlideView index={i} scrollX={scrollX} slide={item} visualHeight={visualHeight} width={width} />
        )}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
      />

      <View style={{ gap: 10, paddingBottom: 10, paddingHorizontal: 20, paddingTop: 6 }}>
        <PrimaryButton
          icon={<ArrowRight color={colors.accentInk} size={18} strokeWidth={2.3} />}
          label="Get started"
          onPress={getStarted}
          style={{ borderRadius: radius.pill }}
        />
        <TextButton
          label="Browse markets as guest"
          onPress={lookAround}
          style={{
            backgroundColor: 'rgba(255,255,255,0.04)',
            borderColor: 'rgba(255,255,255,0.1)',
            borderRadius: radius.pill,
            borderWidth: 1,
            minHeight: 48,
            paddingVertical: 10,
          }}
        />
        <Text style={[text.micro, { color: colors.textFaint, marginTop: 2, textAlign: 'center' }]}>
          Pulse never holds your keys or funds.
        </Text>
      </View>
    </Screen>
  )
}
