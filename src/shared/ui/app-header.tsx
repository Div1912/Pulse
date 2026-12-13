import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Bell, ChevronDown, History, Search } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { $session, displayName } from '@/features/auth/session-store'
import { openDrawer } from '@/features/shell/drawer-store'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { GLASS_EDGE, GLASS_FILL, GlassFill } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import type { Href } from 'expo-router'

const pill = {
  alignItems: 'center' as const,
  backgroundColor: GLASS_FILL,
  borderColor: GLASS_EDGE,
  borderRadius: radius.pill,
  borderWidth: 1,
  flexDirection: 'row' as const,
  height: 44,
  overflow: 'hidden' as const,
}

function IconButton({ href, label, children }: { children: React.ReactNode; href: Href; label: string }) {
  const router = useRouter()
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={() => router.push(href)}
      style={{ alignItems: 'center', height: 44, justifyContent: 'center', width: 44 }}
    >
      {children}
    </AppPressable>
  )
}

/**
 * Top bar of the tabs: the account pill on the left (opens the drawer, or Connect when signed out) and History,
 * Look up and Alerts icons on the right.
 */
export function AppHeader({ connected, onWalletPress }: { connected: boolean; onWalletPress?: () => void }) {
  const router = useRouter()
  const user = useStore($session)?.user
  const name = displayName(user)
  const press = onWalletPress ?? (() => (connected ? openDrawer() : router.push(ROUTES.connect)))

  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', height: 60, justifyContent: 'space-between' }}>
      <AppPressable
        accessibilityLabel={connected ? `Account ${name}, open menu` : 'Connect wallet'}
        onPress={press}
        style={[pill, { gap: 8, paddingLeft: 4, paddingRight: 14 }]}
      >
        <GlassFill blur />
        {connected ? (
          <>
            <Avatar name={name} size={36} />
            <Text numberOfLines={1} style={[text.label, { color: colors.text, maxWidth: 130 }]}>
              {name}
            </Text>
            <ChevronDown color={colors.textMuted} size={16} />
          </>
        ) : (
          <>
            <View style={{ width: 10 }} />
            <Text style={[text.label, { color: colors.text }]}>Connect wallet</Text>
            <View style={{ backgroundColor: colors.textFaint, borderRadius: 4, height: 8, width: 8 }} />
          </>
        )}
      </AppPressable>
      <View style={[pill, { paddingHorizontal: 4 }]}>
        <GlassFill blur />
        <IconButton href={connected ? ROUTES.history : ROUTES.connect} label="History">
          <History color={colors.text} size={20} strokeWidth={1.8} />
        </IconButton>
        <IconButton href={ROUTES.lookup} label="Look up a wallet">
          <Search color={colors.text} size={20} strokeWidth={1.8} />
        </IconButton>
        <IconButton href={ROUTES.alerts} label="Alerts">
          <Bell color={colors.text} size={20} strokeWidth={1.8} />
        </IconButton>
      </View>
    </View>
  )
}
