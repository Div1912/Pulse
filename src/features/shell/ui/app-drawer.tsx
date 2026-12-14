import { useStore } from '@nanostores/react'
import { BlurView } from 'expo-blur'
import { useRouter, type Href } from 'expo-router'
import {
  ArrowLeftRight,
  Bell,
  ChartCandlestick,
  ChevronRight,
  Copy,
  FlaskConical,
  Ghost,
  History as HistoryIcon,
  Lock,
  QrCode,
  ScanLine,
  Search,
  Send,
  Settings,
  Users,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react-native'
import { useEffect, type ComponentRef, type RefObject } from 'react'
import {
  BackHandler,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from 'react-native'
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler'
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'

import { $session, displayName } from '@/features/auth/session-store'
import { $practiceOn, setPracticeOn } from '@/features/practice/practice-store'
import { $drawerManage, $drawerOpen, closeDrawer, setDrawerManage } from '@/features/shell/drawer-store'
import { isBackendConfigured } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { SPRING } from '@/shared/motion'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { glass, hasNativeLiquidGlass, Sheen } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseMark } from '@/shared/ui/pulse-mark'

import { DrawerManage } from './drawer-manage'

function DrawerRow({
  accent = false,
  badge,
  first = false,
  Icon,
  label,
  onPress,
  trailing,
}: {
  accent?: boolean
  badge?: string
  first?: boolean
  Icon: LucideIcon
  label: string
  onPress?: () => void
  trailing?: React.ReactNode
}) {
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderTopColor: first ? 'transparent' : 'rgba(255,255,255,0.06)',
        borderTopWidth: first ? 0 : StyleSheet.hairlineWidth,
        flexDirection: 'row',
        gap: 12,
        minHeight: 52,
        paddingHorizontal: 14,
        paddingVertical: 10,
      }}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: accent ? colors.accentTint : '#17191E',
          borderColor: accent ? 'rgba(97,238,129,0.28)' : 'rgba(255,255,255,0.08)',
          borderRadius: 11,
          borderWidth: 1,
          height: 34,
          justifyContent: 'center',
          width: 34,
        }}
      >
        <Icon color={accent ? colors.accent : colors.text} size={17} strokeWidth={1.9} />
      </View>
      <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text, flex: 1, fontSize: 14.5 }]}>
        {label}
      </Text>
      {badge ? (
        <View
          style={{
            backgroundColor: accent ? colors.accentTint : '#181A20',
            borderColor: accent ? 'rgba(97,238,129,0.28)' : glass.edgeSubtle,
            borderRadius: radius.pill,
            borderWidth: 1,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Text
            style={{
              color: accent ? colors.accent : colors.textMuted,
              fontFamily: fonts.semibold,
              fontSize: 10.5,
              letterSpacing: 0.4,
            }}
          >
            {badge}
          </Text>
        </View>
      ) : null}
      {trailing ?? <ChevronRight color={colors.textFaint} size={16} />}
    </AppPressable>
  )
}

const SectionLabel = ({ children }: { children: string }) => (
  <Text
    style={{
      color: colors.textMuted,
      fontFamily: fonts.bold,
      fontSize: 10.5,
      letterSpacing: 1.4,
      marginBottom: 8,
      marginLeft: 4,
      marginTop: 18,
      textTransform: 'uppercase',
    }}
  >
    {children}
  </Text>
)

/** Obsidian Liquid Glass account sidebar: slides in from the left matching Pulse's bento card + lime aesthetic. */
export function AppDrawer({
  blurTarget: _blurTarget,
}: {
  blurTarget?: RefObject<ComponentRef<typeof View> | null> | null
}) {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const open = useStore($drawerOpen)
  const session = useStore($session)
  const practiceOn = useStore($practiceOn)
  const managing = useStore($drawerManage)
  const reducedMotion = Boolean(useReducedMotion())
  const panelWidth = Math.min(344, Math.round(width * 0.84))
  const progress = useSharedValue(0)
  const nativeLiquid = hasNativeLiquidGlass()

  useEffect(() => {
    progress.set(reducedMotion ? withTiming(open ? 1 : 0, { duration: 120 }) : withSpring(open ? 1 : 0, SPRING))
  }, [open, progress, reducedMotion])

  const closeSwipe = usePanGesture({
    activeOffsetX: [-20, 20],
    enabled: open,
    failOffsetY: [-16, 16],
    onDeactivate: (event) => {
      'worklet'
      if (!event.canceled && (event.translationX < -54 || event.velocityX < -480)) {
        runOnJS(closeDrawer)()
      } else {
        progress.set(reducedMotion ? withTiming(1, { duration: 100 }) : withSpring(1, SPRING))
      }
    },
    onFinalize: (event) => {
      'worklet'
      if (event.canceled) {
        progress.set(reducedMotion ? withTiming(1, { duration: 100 }) : withSpring(1, SPRING))
      }
    },
    onUpdate: (event) => {
      'worklet'
      if (event.translationX < 0) {
        const next = Math.max(0, Math.min(1, 1 + event.translationX / panelWidth))
        progress.set(next)
      }
    },
  })

  useEffect(() => {
    if (!open) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (managing) {
        setDrawerManage(false)
        return true
      }
      closeDrawer()
      return true
    })
    return () => sub.remove()
  }, [managing, open])

  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.value, [0, 1], [-panelWidth - 12, 0]) }],
  }))
  const scrim = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [0, 0.68]) }))

  const user = session?.user
  const name = displayName(user)
  const synced = session !== null && !session.user.local && isBackendConfigured

  const go = (href: Href) => {
    closeDrawer()
    router.push(href)
  }

  return (
    <View pointerEvents={open ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#030406' }, scrim]}>
        <AppPressable
          accessibilityLabel="Close menu"
          haptic={false}
          onPress={closeDrawer}
          style={StyleSheet.absoluteFill}
          wrapperStyle={StyleSheet.absoluteFill}
        >
          <View style={StyleSheet.absoluteFill} />
        </AppPressable>
      </Animated.View>

      <GestureDetector gesture={closeSwipe}>
        <Animated.View
          renderToHardwareTextureAndroid
          style={[
            {
              backgroundColor: nativeLiquid ? 'rgba(10,11,14,0.88)' : 'rgba(10,11,14,0.96)',
              borderBottomRightRadius: 30,
              borderColor: 'rgba(255,255,255,0.13)',
              borderTopRightRadius: 30,
              borderWidth: 1,
              borderLeftWidth: 0,
              bottom: 0,
              left: 0,
              overflow: 'hidden',
              paddingBottom: insets.bottom + 14,
              paddingHorizontal: 18,
              paddingTop: insets.top + 14,
              position: 'absolute',
              top: 0,
              width: panelWidth,
            },
            glass.shadow,
            panel,
          ]}
        >
          {open && Platform.OS === 'ios' ? (
            <BlurView intensity={44} pointerEvents="none" style={StyleSheet.absoluteFill} tint="dark" />
          ) : null}

          <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <RadialGradient cx="18%" cy="8%" id="drawerGlow" r="68%">
                <Stop offset="0%" stopColor={practiceOn ? '#F5CA63' : colors.accent} stopOpacity="0.14" />
                <Stop offset="100%" stopColor="#0A0B0E" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Rect fill="url(#drawerGlow)" height="100" width="100" x="0" y="0" />
          </Svg>
          <Sheen strength={0.22} />

          {/* Drawer Top Bar */}
          {user && managing ? null : (
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 14,
                minHeight: 40,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 9 }}>
                <PulseMark color={colors.accent} size={20} />
                <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.3 }}>
                  Pulse
                </Text>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: practiceOn ? 'rgba(242,193,78,0.14)' : colors.accentTint,
                    borderColor: practiceOn ? 'rgba(242,193,78,0.3)' : 'rgba(97,238,129,0.28)',
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    flexDirection: 'row',
                    gap: 5,
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                  }}
                >
                  <View
                    style={{
                      backgroundColor: practiceOn ? colors.riskyFg : colors.accent,
                      borderRadius: 3,
                      height: 6,
                      width: 6,
                    }}
                  />
                  <Text
                    style={{
                      color: practiceOn ? colors.riskyFg : colors.accent,
                      fontFamily: fonts.bold,
                      fontSize: 9.5,
                      letterSpacing: 0.9,
                    }}
                  >
                    {practiceOn ? 'PRACTICE' : synced ? 'LIVE' : 'LOCAL'}
                  </Text>
                </View>
              </View>
              <GlassIconButton
                accessibilityLabel="Close menu"
                icon={<X color={colors.text} size={18} strokeWidth={2} />}
                onPress={closeDrawer}
                size={36}
              />
            </View>
          )}

          {user && managing ? (
            <DrawerManage onBack={() => setDrawerManage(false)} />
          ) : (
            <ScrollView contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
              {user ? (
                <>
                  <GroupCard style={{ borderRadius: 22, gap: 12, padding: 14 }}>
                    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
                      <Avatar name={name} size={46} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text numberOfLines={1} style={[text.headline, { color: colors.text, fontSize: 17 }]}>
                          {name}
                        </Text>
                        <Text style={[text.caption, { color: colors.textMuted }]}>Connected Solana wallet</Text>
                      </View>
                    </View>
                    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                      <AppPressable
                        accessibilityLabel="Share wallet address"
                        onPress={() => void Share.share({ message: user.wallet })}
                        style={{
                          alignItems: 'center',
                          backgroundColor: '#17191E',
                          borderColor: glass.edgeSubtle,
                          borderRadius: radius.pill,
                          borderWidth: 1,
                          flexDirection: 'row',
                          gap: 6,
                          paddingHorizontal: 11,
                          paddingVertical: 7,
                        }}
                      >
                        <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                          {shortAddress(user.wallet, 4, 4)}
                        </Text>
                        <Copy color={colors.textMuted} size={12} />
                      </AppPressable>
                      <AppPressable
                        accessibilityLabel="Switch wallet"
                        onPress={() => setDrawerManage(true)}
                        style={{
                          alignItems: 'center',
                          backgroundColor: '#181A20',
                          borderColor: glass.edge,
                          borderRadius: radius.pill,
                          borderWidth: 1,
                          flexDirection: 'row',
                          gap: 6,
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                        }}
                      >
                        <ArrowLeftRight color={colors.text} size={13} strokeWidth={2} />
                        <Text style={[text.label, { color: colors.text, fontSize: 12 }]}>Switch</Text>
                      </AppPressable>
                    </View>
                  </GroupCard>

                  <SectionLabel>Account</SectionLabel>
                  <GroupCard style={{ borderRadius: 22, padding: 0 }}>
                    <DrawerRow Icon={Settings} first label="Manage" onPress={() => setDrawerManage(true)} />
                    <DrawerRow
                      accent={practiceOn}
                      badge={practiceOn ? 'ON' : undefined}
                      Icon={FlaskConical}
                      label="Practice mode"
                      onPress={synced ? () => setPracticeOn(!practiceOn) : undefined}
                      trailing={
                        synced ? (
                          <Switch
                            onValueChange={setPracticeOn}
                            thumbColor={practiceOn ? colors.accent : '#9CA0AA'}
                            trackColor={{ false: '#23252C', true: 'rgba(97,238,129,0.42)' }}
                            value={practiceOn}
                          />
                        ) : (
                          <Text style={[text.caption, { color: colors.textFaint }]}>Needs server</Text>
                        )
                      }
                    />
                    <DrawerRow Icon={HistoryIcon} label="History" onPress={() => go(ROUTES.history)} />
                    <DrawerRow badge="Private" Icon={Ghost} label="Shadow Swap" onPress={() => go(ROUTES.shadow)} />
                    <DrawerRow badge="Live" Icon={Lock} label="Trade Watch" onPress={() => go(ROUTES.watch)} />
                    <DrawerRow Icon={Bell} label="Notifications" onPress={() => go(ROUTES.alerts)} />
                  </GroupCard>
                </>
              ) : (
                <GroupCard style={{ borderRadius: 22, gap: 6, padding: 16 }}>
                  <Text style={[text.title, { color: colors.text }]}>Welcome to Pulse</Text>
                  <Text style={[text.body, { color: colors.textMuted }]}>
                    Sign in with your wallet to track holdings, set exits, and trade on Solana.
                  </Text>
                </GroupCard>
              )}

              <SectionLabel>Explore</SectionLabel>
              <GroupCard style={{ borderRadius: 22, padding: 0 }}>
                {user ? <DrawerRow accent first Icon={Send} label="Send" onPress={() => go(ROUTES.send)} /> : null}
                {user ? <DrawerRow Icon={QrCode} label="Receive · my QR" onPress={() => go(ROUTES.receive)} /> : null}
                {user ? <DrawerRow Icon={ScanLine} label="Scan & Pay" onPress={() => go(ROUTES.scan)} /> : null}
                <DrawerRow first={!user} Icon={ChartCandlestick} label="Perps" onPress={() => go(ROUTES.perps)} />
                <DrawerRow Icon={Zap} label="Predict" onPress={() => go(ROUTES.predictHub)} />
                <DrawerRow Icon={Users} label="Smart money" onPress={() => go(ROUTES.smartMoney)} />
                <DrawerRow Icon={Search} label="Look up a wallet" onPress={() => go(ROUTES.lookup)} />
              </GroupCard>

              <View
                style={{
                  borderTopColor: 'rgba(255,255,255,0.06)',
                  borderTopWidth: StyleSheet.hairlineWidth,
                  marginTop: 18,
                  paddingTop: 12,
                }}
              >
                <Text style={[text.micro, { color: colors.textFaint, lineHeight: 15 }]}>
                  Market data by CoinGecko · Pulse never holds your keys · Not financial advice
                </Text>
              </View>
            </ScrollView>
          )}
        </Animated.View>
      </GestureDetector>
    </View>
  )
}
