import { Text, View } from 'react-native'

import { shortAddress } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** A ranked wallet with a Follow button: smart wallets (profit) and top predictors (points). */
export function WalletRow({
  address,
  caption,
  following,
  label,
  onOpen,
  onToggle,
  rank,
  value,
  valueColor = colors.up,
}: {
  address: string
  caption: string
  following: boolean
  label: string | null
  onOpen: () => void
  onToggle: () => void
  rank: number
  value: string
  valueColor?: string
}) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 60 }}>
      <Text style={[text.label, tabular, { color: colors.textFaint, width: 20 }]}>{rank}</Text>
      <AppPressable
        accessibilityLabel={`Open wallet ${label ?? shortAddress(address)}`}
        onPress={onOpen}
        style={{ alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 60 }}
        wrapperStyle={{ flex: 1 }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
            {label ?? shortAddress(address)}
          </Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>{caption}</Text>
        </View>
        <Text style={[text.bodyStrong, tabular, { color: valueColor }]}>{value}</Text>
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
