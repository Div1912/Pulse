import { useStore } from '@nanostores/react'
import { useRouter, type Href } from 'expo-router'
import {
  Bell,
  ChartCandlestick,
  ChevronRight,
  Copy,
  QrCode,
  ScanLine,
  FlaskConical,
  Ghost,
  History as HistoryIcon,
  Search,
  Send,
  Settings,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react-native'
import { useEffect } from 'react'
import { BackHandler, Share, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native'
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { $session, displayName } from '@/features/auth/session-store'
import { $practiceOn, setPracticeOn } from '@/features/practice/practice-store'
import { $drawerManage, $drawerOpen, closeDrawer, setDrawerManage } from '@/features/shell/drawer-store'
import { isBackendConfigured } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { SPRING } from '@/shared/motion'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { glass, Sheen } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

import { DrawerManage } from './drawer-manage'

function Row({
  Icon,
  label,
  onPress,
  trailing,
}: {
  Icon: LucideIcon
  label: string
  onPress?: () => void
  trailing?: React.ReactNode
}) {
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={onPress}
      style={{ alignItems: 'center', flexDirection: 'row', gap: 16, minHeight: 52 }}
    >
      <Icon color={colors.text} size={24} strokeWidth={1.8} />
      <Text style={[text.bodyStrong, { color: colors.text, flex: 1 }]}>{label}</Text>
      {trailing ?? <ChevronRight color={colors.textFaint} size={18} />}
    </AppPressable>
  )
}

const Section = ({ children }: { children: string }) => (
  <Text style={[text.label, { color: colors.textMuted, marginTop: 20 }]}>{children}</Text>
)

/** The account drawer: who you are, your account, practice mode and the places you can go. Slides in from the left. */
export function AppDrawer() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const open = useStore($drawerOpen)
  const session = useStore($session)
  const practiceOn = useStore($practiceOn)
  const panelWidth = Math.round(width * 0.82)
  const progress = useSharedValue(0)
  const managing = useStore($drawerManage)

  useEffect(() => {
    progress.value = withSpring(open ? 1 : 0, SPRING)
  }, [open, progress])

  useEffect(() => {
    if (!open) return
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeDrawer()
      return true
    })
    return () => sub.remove()
  }, [open])

  const panel = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.value, [0, 1], [-panelWidth, 0]) }],
  }))
  const scrim = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [0, 0.55]) }))

  const user = session?.user
  const name = displayName(user)
  const synced = session !== null && !session.user.local && isBackendConfigured

  const go = (href: Href) => {
    closeDrawer()
    router.push(href)
  }

  return (
    <View pointerEvents={open ? 'auto' : 'none'} style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, scrim]}>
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
      <Animated.View
        style={[
          {
            backgroundColor: glass.fillModal,
            borderRightColor: glass.edge,
            borderRightWidth: 1,
            bottom: 0,
            left: 0,
            overflow: 'hidden',
            paddingBottom: insets.bottom + 16,
            paddingHorizontal: 24,
            paddingTop: insets.top + 24,
            position: 'absolute',
            top: 0,
            width: panelWidth,
          },
          glass.shadow,
          panel,
        ]}
      >
        <Sheen strength={0.18} />
        {user && managing ? <DrawerManage onBack={() => setDrawerManage(false)} /> : null}
        {user && managing ? null : user ? (
          <>
            <Avatar name={name} size={72} />
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, marginTop: 14 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text numberOfLines={1} style={[text.titleXl, { color: colors.text }]}>
                  {name}
                </Text>
                <AppPressable
                  accessibilityLabel="Share wallet address"
                  onPress={() => void Share.share({ message: user.wallet })}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}
                >
                  <Text style={[text.body, { color: colors.textMuted }]}>{shortAddress(user.wallet, 4, 4)}</Text>
                  <Copy color={colors.textMuted} size={14} />
                </AppPressable>
              </View>
              <AppPressable
                accessibilityLabel="Switch wallet"
                onPress={() => setDrawerManage(true)}
                style={{
                  backgroundColor: colors.surface2,
                  borderRadius: radius.pill,
                  paddingHorizontal: 18,
                  paddingVertical: 12,
                }}
              >
                <Text style={[text.label, { color: colors.text }]}>Switch</Text>
              </AppPressable>
            </View>

            <Section>Account</Section>
            <Row Icon={Settings} label="Manage" onPress={() => setDrawerManage(true)} />
            <Row
              Icon={FlaskConical}
              label="Practice mode"
              onPress={synced ? () => setPracticeOn(!practiceOn) : undefined}
              trailing={
                synced ? (
                  <Switch onValueChange={setPracticeOn} value={practiceOn} />
                ) : (
                  <Text style={[text.caption, { color: colors.textFaint }]}>Needs server</Text>
                )
              }
            />
            <Row Icon={HistoryIcon} label="History" onPress={() => go(ROUTES.history)} />
            <Row Icon={Ghost} label="Shadow Swap" onPress={() => go(ROUTES.shadow)} />
            <Row Icon={Bell} label="Notifications" onPress={() => go(ROUTES.alerts)} />
          </>
        ) : (
          <Text style={[text.titleXl, { color: colors.text }]}>Pulse</Text>
        )}

        {managing ? null : (
          <>
            <Section>Explore</Section>
            {user ? <Row Icon={Send} label="Send" onPress={() => go(ROUTES.send)} /> : null}
            {user ? <Row Icon={QrCode} label="Receive · my QR" onPress={() => go(ROUTES.receive)} /> : null}
            {user ? <Row Icon={ScanLine} label="Scan & Pay" onPress={() => go(ROUTES.scan)} /> : null}
            <Row Icon={ChartCandlestick} label="Perps" onPress={() => go(ROUTES.perps)} />
            <Row Icon={Zap} label="Predict" onPress={() => go(ROUTES.predictHub)} />
            <Row Icon={Users} label="Smart money" onPress={() => go(ROUTES.smartMoney)} />
            <Row Icon={Search} label="Look up a wallet" onPress={() => go(ROUTES.lookup)} />

            <View style={{ flex: 1 }} />
            <Text style={[text.micro, { color: colors.textFaint }]}>
              Market data by CoinGecko. Pulse never holds your keys. Not financial advice.
            </Text>
          </>
        )}
      </Animated.View>
    </View>
  )
}
