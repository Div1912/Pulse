import { useRouter } from 'expo-router'
import { useRef } from 'react'
import { Text, useWindowDimensions, View, type FlatList } from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated'

import { updatePrefs } from '@/features/auth/session-store'
import { CandlesVisual, KeysVisual, VisualFade, type VisualProps } from '@/features/onboarding/ui/onboarding-ui-visuals'
import { ClipOneVisual, ClipTwoVisual } from '@/features/onboarding/ui/onboarding-ui-video'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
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
  // The picture drifts a little slower than the page and the words fade, so a swipe feels like depth, not a cut.
  const visualStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(scrollX.value, input, [width * 0.3, 0, -width * 0.3], Extrapolation.CLAMP) },
        { scale: interpolate(scrollX.value, input, [0.92, 1, 0.92], Extrapolation.CLAMP) },
      ],
    }
  })
  const textStyle = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return {
      opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP),
      transform: [
        { translateX: interpolate(scrollX.value, input, [width * 0.12, 0, -width * 0.12], Extrapolation.CLAMP) },
      ],
    }
  })

  return (
    <View style={{ width }}>
      <Animated.View style={[{ height: visualHeight, width }, visualStyle]}>
        <slide.Visual height={visualHeight} width={width} />
        <VisualFade width={width} />
      </Animated.View>
      <Animated.View style={[{ gap: 10, paddingHorizontal: 20 }, textStyle]}>
        <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: 40, lineHeight: 44 }}>{slide.title}</Text>
        <Text style={[text.bodyStrong, { color: colors.textMuted, fontFamily: fonts.regular }]}>{slide.body}</Text>
      </Animated.View>
    </View>
  )
}

/** One of the thin bars across the top: the current page's bar fills with the accent as you swipe. */
function Bar({ index, scrollX, width }: { index: number; scrollX: SharedValue<number>; width: number }) {
  const fill = useAnimatedStyle(() => {
    const input = [(index - 1) * width, index * width, (index + 1) * width]
    return { opacity: interpolate(scrollX.value, input, [0, 1, 0], Extrapolation.CLAMP) }
  })
  return (
    <View style={{ backgroundColor: colors.surface3, borderRadius: 2, flex: 1, height: 4, overflow: 'hidden' }}>
      <Animated.View style={[{ backgroundColor: colors.accent, flex: 1 }, fill]} />
    </View>
  )
}

export function OnboardingFeatureWelcome() {
  const router = useRouter()
  const { height, width } = useWindowDimensions()
  const listRef = useRef<FlatList<Slide>>(null)
  const scrollX = useSharedValue(0)
  const visualHeight = Math.round(Math.min(380, Math.max(270, height * 0.42)))

  const onScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      scrollX.value = event.contentOffset.x
    },
  })

  function connectWallet() {
    updatePrefs({ onboardingDone: true })
    router.push(ROUTES.connect)
  }

  function lookAround() {
    updatePrefs({ guest: true, onboardingDone: true })
    router.replace(ROUTES.discover)
  }

  return (
    <Screen glowOnTop style={{ paddingHorizontal: 0 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, height: 20, paddingHorizontal: 20 }}>
        {slides.map((slide, i) => (
          <Bar index={i} key={slide.id} scrollX={scrollX} width={width} />
        ))}
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', height: 48, paddingHorizontal: 20 }}>
        <PulseMark size={32} />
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

      <View style={{ height: 156, paddingHorizontal: 20 }}>
        <PrimaryButton label="Connect wallet" onPress={connectWallet} />
        <TextButton label="Look around first" onPress={lookAround} style={{ marginTop: 4 }} />
        <Text style={[text.caption, { color: colors.textFaint, marginTop: 4, textAlign: 'center' }]}>
          Pulse never holds your keys or funds. Not financial advice.
        </Text>
      </View>
    </Screen>
  )
}
