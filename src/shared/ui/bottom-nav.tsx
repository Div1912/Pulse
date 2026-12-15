import { BlurView } from 'expo-blur'
import * as Haptics from 'expo-haptics'
import { ArrowLeftRight, ChartLine, House, Swords, Wallet, type LucideIcon } from 'lucide-react-native'
import type { Tabs } from 'expo-router'
import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ComponentRef,
  type ReactNode,
  type RefObject,
} from 'react'
import { Platform, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native'
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, fonts, TAB_BAR_HEIGHT } from '@/shared/tokens'
import { homeDockProgress } from '@/shared/ui/floating-dock-state'
import { glass, GlassFill, hasNativeLiquidGlass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

export type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]

type ExpoGlassEffectModule = typeof import('expo-glass-effect')

let glassEffect: ExpoGlassEffectModule | null = null
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  glassEffect = require('expo-glass-effect') as ExpoGlassEffectModule
} catch {
  glassEffect = null
}

/** Tab labels. A route not listed here stays off the bar. */
const TABS: Record<string, { icon: LucideIcon; label: string }> = {
  discover: { icon: House, label: 'Home' },
  markets: { icon: ChartLine, label: 'Markets' },
  portfolio: { icon: Wallet, label: 'Portfolio' },
  trade: { icon: ArrowLeftRight, label: 'Trade' },
  versus: { icon: Swords, label: 'Versus' },
}

const INACTIVE_COLOR = 'rgba(255,255,255,0.56)'

/** Crisp elastic liquid-glass springs: lead glides first, tail follows fluidly with zero mushy lag. */
const LEAD_SPRING = { damping: 24, mass: 0.85, stiffness: 280 } as const
const TAIL_SPRING = { damping: 26, mass: 1.05, stiffness: 200 } as const
const ICON_SPRING = { damping: 20, mass: 0.8, stiffness: 280 } as const

/** Floating frosted glass tab item: Pulse lime accent when active, cool muted grey when inactive. */
export function GlassTabItem({
  focused,
  Icon,
  label,
  onPress,
}: {
  focused: boolean
  Icon: LucideIcon
  label: string
  onPress: () => void
}) {
  const color = focused ? colors.accent : INACTIVE_COLOR
  const reducedMotion = Boolean(useReducedMotion())
  const activeAnim = useSharedValue(focused ? 1 : 0)

  useEffect(() => {
    activeAnim.set(
      reducedMotion ? withTiming(focused ? 1 : 0, { duration: 0 }) : withSpring(focused ? 1 : 0, ICON_SPRING),
    )
  }, [activeAnim, focused, reducedMotion])

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -1.5 * activeAnim.value }, { scale: 0.96 + 0.1 * activeAnim.value }],
  }))

  return (
    <AppPressable
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      haptic={false}
      onPress={onPress}
      style={styles.item}
      wrapperStyle={styles.itemWrap}
    >
      <Animated.View style={iconStyle}>
        <Icon color={color} size={21} strokeWidth={focused ? 2.2 : 1.75} />
      </Animated.View>
      <Text style={[styles.label, { color, fontFamily: focused ? fonts.semibold : fonts.medium }]}>{label}</Text>
    </AppPressable>
  )
}

/**
 * Floating pill-shaped Liquid Glass tab bar keeping real background blur diffusion
 * (`BlurTargetView` + `dimezisBlurViewSdk31Plus` on Android, `GlassView` on iOS 26+),
 * paired with a smooth spring-animated Pulse lime active capsule.
 */
export function GlassTabBar({
  blurTarget,
  emitter,
  navigateToTab,
  state,
}: BottomTabBarProps & { blurTarget?: RefObject<ComponentRef<typeof View> | null> | null }) {
  const insets = useSafeAreaInsets()
  const [barWidth, setBarWidth] = useState(0)
  const nativeLiquid = hasNativeLiquidGlass() && glassEffect !== null

  const visibleRoutes = state.routes
    .map((route, index) => ({ index, route, tab: TABS[route.name] }))
    .filter(
      (
        entry,
      ): entry is { index: number; route: (typeof state.routes)[number]; tab: { icon: LucideIcon; label: string } } =>
        Boolean(entry.tab),
    )

  const activeVisibleIndex = Math.max(
    0,
    visibleRoutes.findIndex((entry) => entry.index === state.index),
  )

  const innerWidth = Math.max(0, barWidth - 8)
  const itemWidth = visibleRoutes.length > 0 ? innerWidth / visibleRoutes.length : 0
  const reducedMotion = Boolean(useReducedMotion())
  const leftX = useSharedValue(0)
  const rightX = useSharedValue(0)
  const prevIndexRef = useRef<number | null>(null)
  const prevWidthRef = useRef(0)

  useEffect(() => {
    if (itemWidth <= 0) return
    const targetLeft = activeVisibleIndex * itemWidth
    const targetRight = targetLeft + itemWidth

    if (prevIndexRef.current === null || prevWidthRef.current !== itemWidth || reducedMotion) {
      prevIndexRef.current = activeVisibleIndex
      prevWidthRef.current = itemWidth
      leftX.set(reducedMotion ? withTiming(targetLeft, { duration: 120, easing: Easing.out(Easing.quad) }) : targetLeft)
      rightX.set(
        reducedMotion ? withTiming(targetRight, { duration: 120, easing: Easing.out(Easing.quad) }) : targetRight,
      )
      return
    }

    const movingRight = activeVisibleIndex >= prevIndexRef.current
    prevIndexRef.current = activeVisibleIndex

    leftX.set(withSpring(targetLeft, movingRight ? TAIL_SPRING : LEAD_SPRING))
    rightX.set(withSpring(targetRight, movingRight ? LEAD_SPRING : TAIL_SPRING))
  }, [activeVisibleIndex, itemWidth, leftX, reducedMotion, rightX])

  const indicatorStyle = useAnimatedStyle(() => {
    if (itemWidth <= 0) return { transform: [{ translateX: 0 }] }
    const span = Math.max(itemWidth * 0.88, rightX.value - leftX.value)
    const center = (leftX.value + rightX.value) / 2
    const scaleX = span / itemWidth
    const scaleY = Math.max(0.88, 1 - Math.max(0, scaleX - 1) * 0.24)
    return {
      transform: [{ translateX: center - itemWidth / 2 }, { scaleX }, { scaleY }],
    }
  })

  const dockSinkStyle = useAnimatedStyle(() => {
    const p = homeDockProgress.value
    if (reducedMotion) {
      return {
        transform: [{ translateY: p > 0.5 ? 6 : 0 }],
      }
    }
    return {
      transform: [
        { translateY: interpolate(p, [0, 1], [0, 7], Extrapolation.EXTEND) },
        { scale: interpolate(p, [0, 1], [1, 0.968], Extrapolation.CLAMP) },
      ],
    }
  })

  const onLayout = (e: LayoutChangeEvent) => setBarWidth(e.nativeEvent.layout.width)

  const content = (
    <>
      {itemWidth > 0 ? (
        <Animated.View
          renderToHardwareTextureAndroid
          style={[
            styles.activePill,
            nativeLiquid ? styles.activePillNative : styles.activePillFallback,
            { width: itemWidth },
            indicatorStyle,
          ]}
        >
          <GlassFill
            blur={nativeLiquid}
            glassEffectStyle="clear"
            interactive={false}
            strength={0.14}
            tintColor="rgba(97,238,129,0.16)"
          />
        </Animated.View>
      ) : null}
      {visibleRoutes.map(({ index, route, tab }) => {
        const focused = state.index === index
        return (
          <GlassTabItem
            focused={focused}
            Icon={tab.icon}
            key={route.key}
            label={tab.label}
            onPress={() => {
              const event = emitter.emit({ canPreventDefault: true, target: route.key, type: 'tabPress' })
              if (!focused && !event.defaultPrevented) {
                void Haptics.selectionAsync()
                navigateToTab(route.key)
              }
            }}
          />
        )
      })}
    </>
  )

  return (
    <Animated.View pointerEvents="box-none" style={[styles.wrap, { paddingBottom: insets.bottom + 8 }, dockSinkStyle]}>
      <TabBarHost blurTarget={blurTarget} onLayout={onLayout}>
        {content}
      </TabBarHost>
    </Animated.View>
  )
}

export const BottomNav = GlassTabBar

function TabBarHost({
  blurTarget,
  children,
  onLayout,
}: {
  blurTarget?: RefObject<ComponentRef<typeof View> | null> | null
  children: ReactNode
  onLayout: (e: LayoutChangeEvent) => void
}) {
  if (hasNativeLiquidGlass() && glassEffect) {
    const NativeGlassView = glassEffect.GlassView
    return (
      <NativeGlassView
        colorScheme="dark"
        glassEffectStyle="regular"
        isInteractive
        onLayout={onLayout}
        style={[styles.barBase, glass.shadow]}
        tintColor={glass.iosRegularTint}
      >
        {children}
      </NativeGlassView>
    )
  }

  return (
    <View onLayout={onLayout} style={[styles.barBase, styles.barFallback, glass.shadow]}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={48} pointerEvents="none" style={StyleSheet.absoluteFill} tint="dark" />
      ) : blurTarget != null ? (
        <BlurView
          blurMethod="dimezisBlurViewSdk31Plus"
          blurReductionFactor={16}
          blurTarget={blurTarget ?? undefined}
          intensity={40}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          tint="dark"
        />
      ) : null}
      <Sheen strength={0.14} />
      {children}
    </View>
  )
}

const BAR_HEIGHT = TAB_BAR_HEIGHT - 12

const styles = StyleSheet.create({
  activePill: {
    borderRadius: 28,
    height: BAR_HEIGHT - 10,
    left: 4,
    overflow: 'hidden',
    position: 'absolute',
    top: 4,
  },
  activePillFallback: {
    backgroundColor: 'rgba(97,238,129,0.1)',
    borderColor: 'rgba(97,238,129,0.22)',
    borderWidth: 1,
  },
  activePillNative: {
    backgroundColor: 'transparent',
  },
  barBase: {
    borderRadius: 34,
    flexDirection: 'row',
    height: BAR_HEIGHT,
    overflow: 'hidden',
    padding: 4,
  },
  barFallback: {
    backgroundColor: glass.tabBarFill,
    borderColor: glass.edge,
    borderWidth: 1,
  },
  item: {
    alignItems: 'center',
    borderRadius: 28,
    gap: 3,
    height: BAR_HEIGHT - 10,
    justifyContent: 'center',
  },
  itemWrap: { flex: 1 },
  label: { fontSize: 11, lineHeight: 14 },
  wrap: { bottom: 0, left: 0, paddingHorizontal: 16, position: 'absolute', right: 0 },
})
