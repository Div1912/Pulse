import { Wallet } from 'lucide-react-native'
import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'

import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** "Wallet ●" pill from the reference header. Dot = accent when signed in, faint in guest mode. */
export function WalletPill({ connected, onPress }: { connected: boolean; onPress?: () => void }) {
  return (
    <AppPressable
      accessibilityLabel={connected ? 'Wallet, connected' : 'Wallet, not connected'}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: colors.surface2,
        borderRadius: radius.pill,
        flexDirection: 'row',
        gap: 8,
        height: 40,
        paddingHorizontal: 14,
      }}
    >
      <Wallet color={colors.text} size={18} strokeWidth={1.75} />
      <Text style={[text.label, { color: colors.text }]}>Wallet</Text>
      <View
        style={{ backgroundColor: connected ? colors.accent : colors.textFaint, borderRadius: 4, height: 8, width: 8 }}
      />
    </AppPressable>
  )
}

/** The wallet pill opens the account sheet (S14) when signed in, and Connect otherwise. */
export function AppHeader({ connected, onWalletPress }: { connected: boolean; onWalletPress?: () => void }) {
  const router = useRouter()
  const press = onWalletPress ?? (() => router.push(connected ? ROUTES.account : ROUTES.connect))
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', height: 56, justifyContent: 'space-between' }}>
      <Text style={[text.titleXl, { color: colors.text }]}>Pulse</Text>
      <WalletPill connected={connected} onPress={press} />
    </View>
  )
}
