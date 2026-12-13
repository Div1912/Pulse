import { ScrollView, Text } from 'react-native'

import type { FeedTab } from '@/shared/api/types'
import { colors, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

export const FEED_TABS: { id: FeedTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'trending', label: 'Trending' },
  { id: 'new', label: 'New' },
  { id: 'memes', label: 'Memes' },
  { id: 'defi', label: 'DeFi' },
  { id: 'staking', label: 'Staking' },
  { id: 'stables', label: 'Stables' },
  { id: 'stocks', label: 'Stocks' },
  { id: 'smart', label: 'Smart money' },
]

/** Text tabs that scroll sideways, with an accent underline on the active one and a hairline under the row. */
export function FeedTabs({ onChange, value }: { onChange: (tab: FeedTab) => void; value: FeedTab }) {
  return (
    <ScrollView
      contentContainerStyle={{ gap: 20 }}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ borderBottomColor: colors.hairline, borderBottomWidth: 1, flexGrow: 0 }}
    >
      {FEED_TABS.map((tab) => {
        const active = tab.id === value
        return (
          <AppPressable
            accessibilityState={{ selected: active }}
            key={tab.id}
            onPress={() => onChange(tab.id)}
            style={{
              borderBottomColor: active ? colors.accent : 'transparent',
              borderBottomWidth: 2,
              justifyContent: 'center',
              marginBottom: -1,
              minHeight: 48,
            }}
          >
            <Text style={[text.label, { color: active ? colors.text : colors.textMuted }]}>{tab.label}</Text>
          </AppPressable>
        )
      })}
    </ScrollView>
  )
}
