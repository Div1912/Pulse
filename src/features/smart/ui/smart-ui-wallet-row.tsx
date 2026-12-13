import { Text, View } from 'react-native'

import type { SmartWallet } from '@/shared/api/types'
import { formatCompactUsd, shortAddress } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

export function WalletRow({
  following,
  onOpen,
  onToggle,
  rank,
  wallet,
}: {
  following: boolean
  onOpen: () => void
  onToggle: () => void
  rank: number
  wallet: SmartWallet
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60 }}>
      <Text style={[text.label, tabular, { color: colors.textFaint, width: 20 }]}>{rank}</Text>
      <AppPressable
        accessibilityLabel={`Open wallet ${wallet.label ?? shortAddress(wallet.address)}`}
        onPress={onOpen}
        style={{ alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 60 }}
        wrapperStyle={{ flex: 1 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
            {wallet.label ?? shortAddress(wallet.address)}
          </Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Profit on {wallet.tokensInProfit} of {wallet.tokensTraded} {wallet.tokensTraded === 1 ? 'token' : 'tokens'}
          </Text>
        </View>
        <Text style={[text.bodyStrong, tabular, { color: colors.up }]}>+{formatCompactUsd(wallet.realizedPnlUsd)}</Text>
      </AppPressable>
      <AppPressable
        accessibilityLabel={following ? 'Following, tap to unfollow' : 'Follow'}
        onPress={onToggle}
        style={{
          alignItems: 'center',
          backgroundColor: following ? colors.accentTint : 'transparent',
          borderColor: following ? colors.accent : colors.textFaint,
          borderRadius: radius.pill,
          borderWidth: 1,
          height: 36,
          justifyContent: 'center',
          minWidth: 92,
          paddingHorizontal: 12,
        }}
      >
        <Text style={[text.label, { color: following ? colors.accent : colors.text }]}>
          {following ? 'Following' : 'Follow'}
        </Text>
      </AppPressable>
    </View>
  )
}
