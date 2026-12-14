import { useStore } from '@nanostores/react'
import * as Haptics from 'expo-haptics'
import { useRouter, type Href } from 'expo-router'
import { Bell, ChevronDown, History, Search } from 'lucide-react-native'
import { useEffect, useRef } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import { $session, displayName } from '@/features/auth/session-store'
import { openDrawer } from '@/features/shell/drawer-store'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { glass, GlassCluster, GlassFill, hasNativeLiquidGlass } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseMark } from '@/shared/ui/pulse-mark'

type UtilityKind = 'history' | 'search' | 'alerts'

function UtilitySquare({
  children,
  dot = false,
  href,
  kind,
  label,
}: {
  children: React.ReactNode
  dot?: boolean
  href: Href
  kind: UtilityKind
  label: string
}) {
  const router = useRouter()
  const nativeLiquid = hasNativeLiquidGlass()
  const reducedMotion = Boolean(useReducedMotion())
  const rotateDeg = useSharedValue(0)
  const scale = useSharedValue(1)
  const shiftY = useSharedValue(0)
  const flash = useSharedValue(0)
  const ringScale = useSharedValue(1)
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (navTimer.current) clearTimeout(navTimer.current)
    },
    [],
  )

  function triggerPress() {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)

    if (!reducedMotion) {
      flash.set(withSequence(withTiming(1, { duration: 90 }), withTiming(0, { duration: 280 })))

      if (kind === 'history') {
        rotateDeg.set(0)
        rotateDeg.set(withTiming(-360, { duration: 420, easing: Easing.out(Easing.cubic) }))
        scale.set(withSequence(withTiming(1.22, { duration: 130 }), withSpring(1, { damping: 14, stiffness: 260 })))
      } else if (kind === 'search') {
        rotateDeg.set(
          withSequence(
            withTiming(-20, { duration: 95, easing: Easing.out(Easing.quad) }),
            withTiming(12, { duration: 110, easing: Easing.inOut(Easing.quad) }),
            withSpring(0, { damping: 14, stiffness: 260 }),
          ),
        )
        scale.set(
          withSequence(
            withTiming(1.26, { duration: 110, easing: Easing.out(Easing.quad) }),
            withSpring(1, { damping: 14, stiffness: 240 }),
          ),
        )
      } else {
        rotateDeg.set(
          withSequence(
            withTiming(-24, { duration: 65 }),
            withTiming(22, { duration: 75 }),
            withTiming(-15, { duration: 70 }),
            withTiming(10, { duration: 65 }),
            withTiming(-5, { duration: 60 }),
            withTiming(0, { duration: 60 }),
          ),
        )
        shiftY.set(withSequence(withTiming(-2.5, { duration: 85 }), withSpring(0, { damping: 14, stiffness: 260 })))
        scale.set(withSequence(withTiming(1.16, { duration: 90 }), withSpring(1, { damping: 14, stiffness: 240 })))
        ringScale.set(1)
        ringScale.set(withTiming(2.8, { duration: 380, easing: Easing.out(Easing.cubic) }))
      }
    }

    if (navTimer.current) clearTimeout(navTimer.current)
    if (reducedMotion || kind === 'alerts') {
      router.push(href)
      return
    }
    navTimer.current = setTimeout(() => {
      router.push(href)
    }, 95)
  }

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: shiftY.value }, { scale: scale.value }, { rotate: `${rotateDeg.value}deg` }],
  }))

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flash.value * 0.28,
  }))

  const dotRingStyle = useAnimatedStyle(() => ({
    opacity: flash.value * 0.85,
    transform: [{ scale: ringScale.value }],
  }))

  return (
    <AppPressable
      accessibilityLabel={label}
      haptic={false}
      onPress={triggerPress}
      style={[
        {
          alignItems: 'center',
          backgroundColor: nativeLiquid ? 'transparent' : glass.fillCard,
          borderColor: nativeLiquid ? 'transparent' : glass.edgeSubtle,
          borderRadius: 13,
          borderWidth: nativeLiquid ? 0 : 1,
          height: 38,
          justifyContent: 'center',
          overflow: 'hidden',
          width: 38,
        },
        glass.shadow,
      ]}
    >
      <GlassFill blur={false} interactive strength={0.08} />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: colors.accent }, flashStyle]}
      />
      <Animated.View style={iconStyle}>{children}</Animated.View>
      {dot ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              {
                borderColor: colors.accent,
                borderRadius: 4,
                borderWidth: 1.5,
                height: 6,
                position: 'absolute',
                right: 7,
                top: 7,
                width: 6,
              },
              dotRingStyle,
            ]}
          />
          <View
            style={{
              backgroundColor: colors.accent,
              borderRadius: 3.5,
              height: 6,
              position: 'absolute',
              right: 7,
              top: 7,
              width: 6,
            }}
          />
        </>
      ) : null}
    </AppPressable>
  )
}

/**
 * Top bar across tabs:
 * - Row 1: Original Pulse heartbeat mark + "Pulse" wordmark on the left, 3 squircle glass utility buttons on the right.
 * - Row 2: Compact wallet/account pill below with accent avatar ring.
 */
export function AppHeader({ connected, onWalletPress }: { connected: boolean; onWalletPress?: () => void }) {
  const router = useRouter()
  const user = useStore($session)?.user
  const name = displayName(user)
  const press = onWalletPress ?? (() => (connected ? openDrawer() : router.push(ROUTES.start)))
  const nativeLiquid = hasNativeLiquidGlass()

  return (
    <View style={{ gap: 8, paddingBottom: 6, paddingTop: 2 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <PulseMark color={colors.accent} size={24} />
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.3 }}>Pulse</Text>
        </View>
        <GlassCluster spacing={8} style={{ flexDirection: 'row', gap: 8 }}>
          <UtilitySquare href={connected ? ROUTES.history : ROUTES.start} kind="history" label="History">
            <History color={colors.text} size={18} strokeWidth={1.85} />
          </UtilitySquare>
          <UtilitySquare href={ROUTES.lookup} kind="search" label="Look up a wallet">
            <Search color={colors.text} size={18} strokeWidth={1.85} />
          </UtilitySquare>
          <UtilitySquare dot={connected} href={ROUTES.alerts} kind="alerts" label="Alerts">
            <Bell color={colors.text} size={18} strokeWidth={1.85} />
          </UtilitySquare>
        </GlassCluster>
      </View>

      <AppPressable
        accessibilityLabel={connected ? `Account ${name}, open menu` : 'Sign in'}
        onPress={press}
        style={[
          {
            alignItems: 'center',
            alignSelf: 'flex-start',
            backgroundColor: nativeLiquid ? 'transparent' : glass.fillCard,
            borderColor: nativeLiquid ? 'transparent' : glass.edgeSubtle,
            borderRadius: radius.pill,
            borderWidth: nativeLiquid ? 0 : 1,
            flexDirection: 'row',
            gap: 8,
            height: 36,
            overflow: 'hidden',
            paddingLeft: 5,
            paddingRight: 12,
          },
          glass.shadow,
        ]}
      >
        <GlassFill blur={false} interactive strength={0.08} />
        {connected ? (
          <>
            <View
              style={{
                borderColor: colors.accent,
                borderRadius: 14,
                borderWidth: 1.5,
                padding: 1,
              }}
            >
              <Avatar name={name} size={22} />
            </View>
            <Text numberOfLines={1} style={[text.label, { color: colors.text, maxWidth: 130 }]}>
              {name}
            </Text>
            <ChevronDown color={colors.textMuted} size={14} />
          </>
        ) : (
          <>
            <View style={{ backgroundColor: colors.accent, borderRadius: 4, height: 7, marginLeft: 7, width: 7 }} />
            <Text style={[text.label, { color: colors.text }]}>Sign in</Text>
            <ChevronDown color={colors.textMuted} size={14} />
          </>
        )}
      </AppPressable>
    </View>
  )
}
