import { Wallet } from 'lucide-react-native'
import { Text, View } from 'react-native'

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

export function AppHeader({ connected, onWalletPress }: { connected: boolean; onWalletPress?: () => void }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', height: 56, justifyContent: 'space-between' }}>
      <Text style={[text.titleXl, { color: colors.text }]}>Pulse</Text>
      <WalletPill connected={connected} onPress={onWalletPress} />
    </View>
  )
}
