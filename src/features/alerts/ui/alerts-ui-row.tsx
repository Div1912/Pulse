import { Text, View } from 'react-native'

import type { AlertItem } from '@/shared/api/types'
import { timeAgo } from '@/shared/format'
import { colors, radius, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** One alert. Drop and liquidity alerts carry Sell buttons; the sell screen re-quotes on tap (PRODUCT T5). */
export function AlertRow({
  alert,
  onBuy,
  onPress,
  onSell,
}: {
  alert: AlertItem
  onBuy: () => void
  onPress: () => void
  onSell: (percent: 50 | 100) => void
}) {
  const followed = alert.type === 'followed_buy'
  const summary = alert.type === 'morning_summary'
  const perp = alert.type === 'perp_funding'
  return (
    <View style={{ gap: 10, paddingVertical: 12 }}>
      <AppPressable
        accessibilityLabel={`${alert.title}. ${alert.caption}`}
        onPress={onPress}
        style={{ flexDirection: 'row', gap: 12, minHeight: 48 }}
      >
        <View
          style={{
            backgroundColor: alert.read ? 'transparent' : colors.accent,
            borderRadius: 4,
            height: 8,
            marginTop: 7,
            width: 8,
          }}
        />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>{alert.title}</Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {alert.caption} · {timeAgo(alert.createdAt)}
          </Text>
        </View>
      </AppPressable>
      <View style={{ flexDirection: 'row', gap: 8, paddingLeft: 20 }}>
        {summary ? (
          <Pill label="Open portfolio" onPress={onPress} />
        ) : perp ? (
          <Pill label="Open perps" onPress={onPress} primary />
        ) : followed ? (
          <>
            {alert.label === 'danger' ? null : <Pill label="Buy $20" onPress={onBuy} primary />}
            <Pill label={alert.label === 'danger' ? 'View (marked Danger)' : 'View'} onPress={onPress} />
          </>
        ) : (
          <>
            <Pill label="Sell half" onPress={() => onSell(50)} />
            <Pill label="Sell all" onPress={() => onSell(100)} />
          </>
        )}
      </View>
    </View>
  )
}

function Pill({ label, onPress, primary = false }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        alignItems: 'center',
        backgroundColor: primary ? colors.accent : 'transparent',
        borderColor: primary ? colors.accent : colors.textFaint,
        borderRadius: radius.pill,
        borderWidth: 1,
        height: 36,
        justifyContent: 'center',
        paddingHorizontal: 16,
      }}
    >
      <Text style={[text.label, { color: primary ? colors.accentInk : colors.text }]}>{label}</Text>
    </AppPressable>
  )
}
