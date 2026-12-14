import { useStore } from '@nanostores/react'
import { Redirect, useRouter } from 'expo-router'
import { ArrowRight, Compass, Wallet } from 'lucide-react-native'
import { useRef, useState } from 'react'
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
import { openGoogleSignIn } from '@/features/google/google-flow'
import { ClipOneVisual, ClipTwoVisual } from '@/features/onboarding/ui/onboarding-ui-video'
import { CandlesVisual, KeysVisual, VisualFade, type VisualProps } from '@/features/onboarding/ui/onboarding-ui-visuals'
import { ApiError } from '@/shared/api/client'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassButton } from '@/shared/ui/glass-button'
import { GoogleMark } from '@/shared/ui/google-mark'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { Screen } from '@/shared/ui/screen'

type Slide = { body: string; id: string; title: string; Visual: (props: VisualProps) => React.JSX.Element }

const slides: readonly Slide[] = [
  {
    body: 'A live Solana feed. Every token gets a Safe, Risky or Danger check from CoinGecko data before you buy.',
    id: 'see',
    title: 'See it first',
    Visual: ClipOneVisual,
  },
  {
    body: 'Set take-profit and stop-loss when you buy. Sell straight from the alert, in two taps.',
    id: 'exit',
    title: 'Exit first',
    Visual: ClipTwoVisual,
  },
  {
    body: 'Call the next 1, 5 or 10-minute candle on any token. Points only. Free, nothing to buy.',
    id: 'call',
    title: 'Call the next candle',
    Visual: CandlesVisual,
  },
  {
    body: 'Your wallet signs every trade. Pulse never holds your keys or your funds, and adds no fee.',
    id: 'keys',
    title: 'Your keys, your control',
    Visual: KeysVisual,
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
      opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(scrollX.value, input, [width * 0.25, 0, -width * 0.25], Extrapolation.CLAMP) },
        { scale: interpolate(scrollX.value, input, [0.92, 1, 0.92], Extrapolation.CLAMP) },
      ],
    }
  })
  const textStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(scrollX.value, input, [width * 0.1, 0, -width * 0.1], Extrapolation.CLAMP) },
      ],
    }
  })

  return (
    <View style={{ flex: 1, justifyContent: 'space-between', width }}>
      <Animated.View style={[{ height: visualHeight, justifyContent: 'center', width }, visualStyle]}>
        <slide.Visual height={visualHeight} width={width} />
        <VisualFade width={width} />
      </Animated.View>
      <Animated.View
        style={[
          {
            alignItems: 'center',
            gap: 8,
            paddingBottom: 14,
            paddingHorizontal: 28,
          },
          textStyle,
        ]}
      >
        <Text
          style={{
            color: colors.text,
            fontFamily: fonts.bold,
            fontSize: 29,
            letterSpacing: -0.6,
            lineHeight: 34,
            textAlign: 'center',
          }}
        >
          {slide.title}
        </Text>
        <Text
          style={{
            color: colors.textMuted,
            fontFamily: fonts.regular,
            fontSize: 14.5,
            lineHeight: 21,
            maxWidth: 332,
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
        'rgba(255,255,255,0.22)',
        '#F5F5F7',
        'rgba(255,255,255,0.22)',
      ]),
      width: interpolate(scrollX.value, input, [6, 24, 6], Extrapolation.CLAMP),
    }
  })
  return <Animated.View style={[{ borderRadius: 3, height: 6 }, pillStyle]} />
}

export function OnboardingFeatureWelcome() {
  const router = useRouter()
  const session = useStore($session)
  const { height, width } = useWindowDimensions()
  const listRef = useRef<FlatList<Slide>>(null)
  const scrollX = useSharedValue(0)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [googleMessage, setGoogleMessage] = useState<string | null>(null)
  const visualHeight = Math.round(Math.min(480, Math.max(320, height * 0.52)))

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

  function connectWallet() {
    updatePrefs({ onboardingDone: true })
    router.push(ROUTES.connect)
  }

  async function onGoogle() {
    setGoogleMessage(null)
    updatePrefs({ onboardingDone: true })
    setGoogleBusy(true)
    try {
      await openGoogleSignIn('signin')
    } catch (error) {
      setGoogleMessage(
        error instanceof ApiError ? error.message : "Couldn't open Google sign-in. Check your connection.",
      )
    } finally {
      setGoogleBusy(false)
    }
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
          height: 44,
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

      <View style={{ paddingBottom: 4, paddingHorizontal: 20, paddingTop: 4 }}>
        {googleMessage ? (
          <Text style={[text.caption, { color: colors.dangerFg, marginBottom: 8, textAlign: 'center' }]}>
            {googleMessage}
          </Text>
        ) : null}

        <PrimaryButton
          icon={<ArrowRight color={colors.accentInk} size={18} strokeWidth={2.4} />}
          label="Get started"
          onPress={getStarted}
          style={{ borderRadius: radius.pill }}
        />

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginVertical: 11 }}>
          <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
          <Text style={[text.micro, { color: colors.textFaint, fontFamily: fonts.bold, letterSpacing: 1 }]}>OR</Text>
          <View style={{ backgroundColor: colors.hairline, flex: 1, height: 1 }} />
        </View>

        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <GlassButton
            accessibilityLabel="Continue with Google"
            icon={<GoogleMark size={20} />}
            loading={googleBusy}
            onPress={() => void onGoogle()}
            style={{
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.14)',
              borderRadius: 25,
              height: 50,
              width: 50,
            }}
            variant="icon"
          />
          <GlassButton
            accessibilityLabel="Connect existing wallet"
            icon={<Wallet color={colors.text} size={19} strokeWidth={1.9} />}
            onPress={connectWallet}
            style={{
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.14)',
              borderRadius: 25,
              height: 50,
              width: 50,
            }}
            variant="icon"
          />
          <SecondaryButton
            icon={<Compass color={colors.text} size={17} strokeWidth={2} />}
            label="Look around first"
            onPress={lookAround}
            style={{
              backgroundColor: 'rgba(255,255,255,0.06)',
              borderColor: 'rgba(255,255,255,0.14)',
              borderRadius: radius.pill,
              height: 50,
            }}
            wrapperStyle={{ flex: 1 }}
          />
        </View>

        <Text style={[text.caption, { color: colors.textFaint, marginTop: 12, textAlign: 'center' }]}>
          Pulse never holds your keys or funds. Not financial advice.
        </Text>
      </View>
    </Screen>
  )
}
