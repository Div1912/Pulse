import { useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { Text, useWindowDimensions, View, type FlatList } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'

import { updatePrefs } from '@/features/auth/session-store'
import { AlertVisual, CallVisual, FeedVisual } from '@/features/onboarding/ui/onboarding-ui-visuals'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { PulseMark } from '@/shared/ui/pulse-mark'
import { Screen } from '@/shared/ui/screen'

type Slide = { body: string; id: string; title: string; Visual: () => React.JSX.Element }

const slides: readonly Slide[] = [
  {
    body: 'A live Solana feed. Every token gets a Safe, Risky or Danger check from CoinGecko data before you buy.',
    id: 'see',
    title: 'See it first',
    Visual: FeedVisual,
  },
  {
    body: 'Set take-profit and stop-loss when you buy. Sell straight from the alert, in two taps.',
    id: 'exit',
    title: 'Exit first',
    Visual: AlertVisual,
  },
  {
    body: 'Call the next 1, 5 or 10-minute candle on any token. Points only. Free, nothing to buy.',
    id: 'call',
    title: 'Call the next candle',
    Visual: CallVisual,
  },
]

const AnimatedFlatList = Animated.FlatList<Slide>

function SlideView({
  index,
  scrollX,
  slide,
  width,
}: {
  index: number
  scrollX: SharedValue<number>
  slide: Slide
  width: number
}) {
  // Content fades and drifts as the page slides, so swiping feels physical instead of a hard cut.
  const animatedStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(scrollX.value, input, [width * 0.18, 0, -width * 0.18], Extrapolation.CLAMP) },
      ],
    }
  })

  return (
    <View style={{ justifyContent: 'center', width }}>
      <Animated.View style={[{ gap: 28, paddingHorizontal: 20 }, animatedStyle]}>
        <slide.Visual />
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: 40, lineHeight: 44 }}>
            {slide.title}
          </Text>
          <Text style={[text.bodyStrong, { color: colors.textMuted, fontFamily: fonts.regular }]}>{slide.body}</Text>
        </View>
      </Animated.View>
    </View>
  )
}

function Dot({ index, scrollX, width }: { index: number; scrollX: SharedValue<number>; width: number }) {
  const animatedStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      backgroundColor: colors.accent,
      opacity: interpolate(scrollX.value, input, [0.25, 1, 0.25], Extrapolation.CLAMP),
      width: interpolate(scrollX.value, input, [8, 24, 8], Extrapolation.CLAMP),
    }
  })
  return <Animated.View style={[{ borderRadius: 4, height: 8 }, animatedStyle]} />
}

export function OnboardingFeatureWelcome() {
  const router = useRouter()
  const { width } = useWindowDimensions()
  const listRef = useRef<FlatList<Slide>>(null)
  const scrollX = useSharedValue(0)
  const [index, setIndex] = useState(0)
  const isLast = index === slides.length - 1

  const onScroll = useAnimatedScrollHandler({
    onMomentumEnd: (event) => {
      runOnJS(setIndex)(Math.round(event.contentOffset.x / width))
    },
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x
    },
  })

  function goTo(next: number) {
    listRef.current?.scrollToIndex({ animated: true, index: next })
    setIndex(next)
  }

  function connectWallet() {
    updatePrefs({ onboardingDone: true })
    router.push(ROUTES.connect)
  }

  function lookAround() {
    updatePrefs({ guest: true, onboardingDone: true })
    router.replace(ROUTES.discover)
  }

  return (
    <Screen style={{ paddingHorizontal: 0 }}>
      <View
        style={{
          alignItems: 'center',
          flexDirection: 'row',
          height: 48,
          justifyContent: 'space-between',
          paddingHorizontal: 20,
        }}
      >
        <PulseMark size={32} />
        {isLast ? null : <TextButton label="Skip" onPress={() => goTo(slides.length - 1)} style={{ width: 64 }} />}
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
        renderItem={({ item, index: i }) => <SlideView index={i} scrollX={scrollX} slide={item} width={width} />}
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1 }}
      />

      <View
        style={{ alignItems: 'center', flexDirection: 'row', gap: 6, justifyContent: 'center', paddingVertical: 16 }}
      >
        {slides.map((slide, i) => (
          <Dot index={i} key={slide.id} scrollX={scrollX} width={width} />
        ))}
      </View>

      <View style={{ height: 156, paddingHorizontal: 20 }}>
        {isLast ? (
          <>
            <PrimaryButton label="Connect wallet" onPress={connectWallet} />
            <TextButton label="Look around first" onPress={lookAround} style={{ marginTop: 4 }} />
            <Text style={[text.caption, { color: colors.textFaint, marginTop: 4, textAlign: 'center' }]}>
              Pulse never holds your keys or funds. Not financial advice.
            </Text>
          </>
        ) : (
          <PrimaryButton label="Next" onPress={() => goTo(index + 1)} />
        )}
      </View>
    </Screen>
  )
}
