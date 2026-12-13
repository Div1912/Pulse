import { useStore } from '@nanostores/react'
import { useRouter, type Href } from 'expo-router'
import { Bell, ChevronDown, History, Search } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { $session, displayName } from '@/features/auth/session-store'
import { openDrawer } from '@/features/shell/drawer-store'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { glass, GlassCluster, GlassFill, hasNativeLiquidGlass } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseMark } from '@/shared/ui/pulse-mark'

function UtilitySquare({
  children,
  dot = false,
  href,
  label,
}: {
  children: React.ReactNode
  dot?: boolean
  href: Href
  label: string
}) {
  const router = useRouter()
  const nativeLiquid = hasNativeLiquidGlass()
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={() => router.push(href)}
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
      {children}
      {dot ? (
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
  const press = onWalletPress ?? (() => (connected ? openDrawer() : router.push(ROUTES.connect)))
  const nativeLiquid = hasNativeLiquidGlass()

  return (
    <View style={{ gap: 8, paddingBottom: 6, paddingTop: 2 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
          <PulseMark color={colors.accent} size={24} />
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.3 }}>Pulse</Text>
        </View>
        <GlassCluster spacing={8} style={{ flexDirection: 'row', gap: 8 }}>
          <UtilitySquare href={connected ? ROUTES.history : ROUTES.connect} label="History">
            <History color={colors.text} size={18} strokeWidth={1.85} />
          </UtilitySquare>
          <UtilitySquare href={ROUTES.lookup} label="Look up a wallet">
            <Search color={colors.text} size={18} strokeWidth={1.85} />
          </UtilitySquare>
          <UtilitySquare dot={connected} href={ROUTES.alerts} label="Alerts">
            <Bell color={colors.text} size={18} strokeWidth={1.85} />
          </UtilitySquare>
        </GlassCluster>
      </View>

      <AppPressable
        accessibilityLabel={connected ? `Account ${name}, open menu` : 'Connect wallet'}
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
            <Text style={[text.label, { color: colors.text }]}>Connect wallet</Text>
            <ChevronDown color={colors.textMuted} size={14} />
          </>
        )}
      </AppPressable>
    </View>
  )
}
