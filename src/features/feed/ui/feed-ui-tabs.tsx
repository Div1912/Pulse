import { Text, View } from 'react-native'

import type { FeedTab } from '@/shared/api/types'
import { colors, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

const TABS: { id: FeedTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'trending', label: 'Trending' },
  { id: 'new', label: 'New' },
  { id: 'smart', label: 'Smart money' },
]

/** Text tabs with an accent underline on the active one and a hairline under the row. */
export function FeedTabs({ onChange, value }: { onChange: (tab: FeedTab) => void; value: FeedTab }) {
  return (
    <View style={{ borderBottomColor: colors.hairline, borderBottomWidth: 1, flexDirection: 'row', gap: 20 }}>
      {TABS.map((tab) => {
        const active = tab.id === value
        return (
          <AppPressable
            accessibilityState={{ selected: active }}
            key={tab.id}
            onPress={() => onChange(tab.id)}
            style={{
              borderBottomColor: active ? colors.accent : 'transparent',
              borderBottomWidth: 2,
              marginBottom: -1,
              minHeight: 48,
              justifyContent: 'center',
            }}
          >
            <Text style={[text.label, { color: active ? colors.text : colors.textMuted }]}>{tab.label}</Text>
          </AppPressable>
        )
      })}
    </View>
  )
}
