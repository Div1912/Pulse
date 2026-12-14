import * as Haptics from 'expo-haptics'
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type ComponentRef,
  type ReactElement,
  type ReactNode,
  type Ref,
} from 'react'
import { View, type ScrollViewProps } from 'react-native'
import {
  GestureDetector,
  ScrollView as GHScrollView,
  usePanGesture,
  type PanGesture,
} from 'react-native-gesture-handler'
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'

import { colors } from '@/shared/tokens'
import { PulseLoader } from '@/shared/ui/pulse-loader'

const MAX_PULL = 78
const PULL_THRESHOLD = 52
const REFRESH_HEIGHT = 54

type RefreshContextValue = {
  pan: PanGesture
  scrollY: SharedValue<number>
}

const PulseRefreshContext = createContext<RefreshContextValue | null>(null)

/**
 * Stable Gesture-Handler ScrollView wired into an enclosing `<PulseRefresh>`.
 * Keep this as a module-level component so passing `renderScrollComponent={renderPulseRefreshScroll}`
 * to FlashList / FlatList / SectionList never remounts the underlying scroll view.
 */
export const PulseRefreshScrollView = forwardRef<
  ComponentRef<typeof GHScrollView>,
  ComponentProps<typeof GHScrollView>
>(function PulseRefreshScrollView({ onScroll, scrollEventThrottle, simultaneousWith, ...rest }, ref) {
  const ctx = useContext(PulseRefreshContext)
  const scrollY = ctx?.scrollY
  const simultaneous = useMemo(() => {
    if (!ctx) return simultaneousWith
    if (!simultaneousWith) return ctx.pan
    return Array.isArray(simultaneousWith) ? [ctx.pan, ...simultaneousWith] : [ctx.pan, simultaneousWith]
  }, [ctx, simultaneousWith])

  return (
    <GHScrollView
      {...rest}
      onScroll={(event) => {
        scrollY?.set(event.nativeEvent.contentOffset.y)
        onScroll?.(event)
      }}
      ref={ref}
      scrollEventThrottle={scrollEventThrottle ?? 16}
      simultaneousWith={simultaneous}
    />
  )
})

/** Stable render prop helper for FlashList / FlatList / SectionList `renderScrollComponent`. */
export function renderPulseRefreshScroll(
  props: ScrollViewProps & { ref?: Ref<ComponentRef<typeof GHScrollView>> },
): ReactElement {
  return <PulseRefreshScrollView {...props} />
}

/**
 * Replaces the native Android/iOS pull-to-refresh spinner with the animated
 * left-to-right `PulseLoader` heartbeat indicator.
 */
export function PulseRefresh({
  children,
  onRefresh,
  refreshing,
}: {
  children: ReactNode
  onRefresh: () => void
  refreshing: boolean
}) {
  const scrollY = useSharedValue(0)
  const pull = useSharedValue(refreshing ? REFRESH_HEIGHT : 0)
  const canPull = useSharedValue(false)
  const isRefreshingSv = useSharedValue(refreshing)
  const thresholdHit = useSharedValue(false)
  const fallbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const fireTick = useCallback(() => {
    void Haptics.selectionAsync()
  }, [])

  const fireRefresh = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    onRefresh()
    if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
    fallbackTimer.current = setTimeout(() => {
      if (!isRefreshingSv.get()) {
        pull.set(withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }))
      }
    }, 500)
  }, [isRefreshingSv, onRefresh, pull])

  const pan = usePanGesture({
    activeOffsetY: [-100000, 10],
    failOffsetX: [-16, 16],
    failOffsetY: [-6, 100000],
    onActivate: () => {
      'worklet'
      if (scrollY.get() > 2 || isRefreshingSv.get()) {
        canPull.set(false)
      }
      thresholdHit.set(false)
    },
    onBegin: () => {
      'worklet'
      canPull.set(scrollY.get() <= 2 && !isRefreshingSv.get())
    },
    onFinalize: (event) => {
      'worklet'
      if (!canPull.get()) return
      canPull.set(false)
      if (!event.canceled && pull.get() >= PULL_THRESHOLD && !isRefreshingSv.get()) {
        pull.set(withTiming(REFRESH_HEIGHT, { duration: 150, easing: Easing.out(Easing.cubic) }))
        runOnJS(fireRefresh)()
      } else if (!isRefreshingSv.get()) {
        pull.set(withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) }))
      }
    },
    onUpdate: (event) => {
      'worklet'
      if (!canPull.get()) return
      const dy = Math.max(0, event.translationY)
      const height = Math.min(MAX_PULL, dy * 0.52)
      pull.set(height)
      if (height >= PULL_THRESHOLD && !thresholdHit.get()) {
        thresholdHit.set(true)
        runOnJS(fireTick)()
      } else if (height < PULL_THRESHOLD && thresholdHit.get()) {
        thresholdHit.set(false)
      }
    },
  })

  useEffect(() => {
    if (refreshing && fallbackTimer.current) {
      clearTimeout(fallbackTimer.current)
      fallbackTimer.current = null
    }
    isRefreshingSv.set(refreshing)
    pull.set(
      withTiming(refreshing ? REFRESH_HEIGHT : 0, {
        duration: refreshing ? 160 : 220,
        easing: Easing.out(Easing.cubic),
      }),
    )
  }, [isRefreshingSv, pull, refreshing])

  useEffect(
    () => () => {
      if (fallbackTimer.current) clearTimeout(fallbackTimer.current)
    },
    [],
  )

  const ctx = useMemo(() => ({ pan, scrollY }), [pan, scrollY])

  const headerStyle = useAnimatedStyle(() => ({
    height: pull.value,
  }))

  const loaderStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pull.value, [8, 38], [0, 1], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(pull.value, [8, PULL_THRESHOLD], [0.78, 1], Extrapolation.CLAMP) }],
  }))

  return (
    <PulseRefreshContext.Provider value={ctx}>
      <GestureDetector gesture={pan}>
        <View style={{ flex: 1 }}>
          <Animated.View style={[{ alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, headerStyle]}>
            <Animated.View style={loaderStyle}>
              <PulseLoader color={colors.accent} size={34} />
            </Animated.View>
          </Animated.View>
          <View style={{ flex: 1 }}>{children}</View>
        </View>
      </GestureDetector>
    </PulseRefreshContext.Provider>
  )
}
