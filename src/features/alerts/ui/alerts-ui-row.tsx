import { Text, View } from 'react-native'

import type { AlertItem } from '@/shared/api/types'
import { timeAgo } from '@/shared/format'
import { colors, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

export function AlertRow({ alert, onPress }: { alert: AlertItem; onPress: () => void }) {
  return (
    <AppPressable
      accessibilityLabel={`${alert.title}. ${alert.caption}`}
      onPress={onPress}
      style={{ flexDirection: 'row', gap: 12, minHeight: 72, paddingVertical: 12 }}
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
  )
}
