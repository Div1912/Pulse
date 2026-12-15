import { Text } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'

import type { FeedTab } from '@/shared/api/types'
import { colors, radius, text } from '@/shared/tokens'
import { glass } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'

export const FEED_TABS: { id: FeedTab; label: string }[] = [
  { id: 'top', label: 'Top' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'trending', label: 'Trending' },
  { id: 'new', label: 'New' },
  { id: 'memes', label: 'Memes' },
  { id: 'defi', label: 'DeFi' },
  { id: 'staking', label: 'Staking' },
  { id: 'stables', label: 'Stables' },
  { id: 'stocks', label: 'Stocks' },
  { id: 'smart', label: 'Smart money' },
]

/** Horizontally scrollable segmented pill tabs for Markets: active pill uses solid Pulse accent with dark ink text. */
export function FeedTabs({ onChange, value }: { onChange: (tab: FeedTab) => void; value: FeedTab }) {
  return (
    <ScrollView
      contentContainerStyle={{ gap: 6, paddingHorizontal: 4, paddingVertical: 4 }}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{
        backgroundColor: 'rgba(13,15,19,0.78)',
        borderColor: 'rgba(255,255,255,0.12)',
        borderRadius: radius.pill,
        borderWidth: 1,
        flexGrow: 0,
      }}
    >
      {FEED_TABS.map((tab) => {
        const active = tab.id === value
        return (
          <AppPressable
            accessibilityState={{ selected: active }}
            key={tab.id}
            onPress={() => onChange(tab.id)}
            style={{
              alignItems: 'center',
              backgroundColor: active ? colors.accent : '#18191D',
              borderColor: active ? colors.accent : glass.edgeSubtle,
              borderRadius: radius.pill,
              borderWidth: 1,
              height: 34,
              justifyContent: 'center',
              paddingHorizontal: 14,
            }}
          >
            <Text style={[text.label, { color: active ? colors.accentInk : colors.textMuted }]}>{tab.label}</Text>
          </AppPressable>
        )
      })}
    </ScrollView>
  )
}
