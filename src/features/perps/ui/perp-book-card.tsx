import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { formatPerpPrice } from '@/features/perps/perp-format'
import { api } from '@/shared/api/client'
import type { PerpBookResponse } from '@/shared/api/types'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'

function ageLabel(at: number): string {
  const s = Math.max(0, Math.floor((Date.now() - at) / 1000))
  if (s < 60) return `${s}s`
  return `${Math.floor(s / 60)}m`
}

/** T6: Live Phoenix L2 order book depth bars + recent prints list. Stale books show "—". */
export function PerpBookCard({ symbol }: { symbol: string }) {
  const [tab, setTab] = useState<'book' | 'trades'>('book')
  const query = useQuery({
    enabled: Boolean(symbol),
    queryFn: () => api<PerpBookResponse>(`/perps/book/${encodeURIComponent(symbol)}`),
    queryKey: ['perp-book', symbol.toLowerCase()],
    refetchInterval: 4_000,
    retry: 1,
    staleTime: 2_000,
  })

  const data = query.data
  const bids = data?.bids.slice(0, 6) ?? []
  const asks = data?.asks.slice(0, 6) ?? []
  const maxCum = Math.max(1e-9, bids[bids.length - 1]?.cumSize ?? 0, asks[asks.length - 1]?.cumSize ?? 0)
  const trades = data?.trades.slice(0, 8) ?? []

  return (
    <GroupCard style={{ gap: 10 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(
            [
              { id: 'book', label: 'Order book' },
              { id: 'trades', label: 'Recent trades' },
            ] as const
          ).map((item) => {
            const active = tab === item.id
            return (
              <AppPressable
                key={item.id}
                onPress={() => setTab(item.id)}
                style={{
                  backgroundColor: active ? colors.accentTint : colors.surface2,
                  borderColor: active ? colors.accent : 'transparent',
                  borderRadius: 999,
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                }}
              >
                <Text
                  style={[
                    text.micro,
                    {
                      color: active ? colors.accent : colors.textMuted,
                      fontFamily: active ? fonts.semibold : fonts.medium,
                    },
                  ]}
                >
                  {item.label}
                </Text>
              </AppPressable>
            )
          })}
        </View>
        <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
          {data && !data.stale && data.spreadPct !== null ? `Spread ${data.spreadPct.toFixed(3)}%` : 'Spread —'}
        </Text>
      </View>

      {tab === 'book' ? (
        !data || data.stale || (bids.length === 0 && asks.length === 0) ? (
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {query.isPending ? 'Loading order book…' : 'Order book unavailable or stale —'}
          </Text>
        ) : (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Bid</Text>
                <Text style={[text.micro, { color: colors.textFaint }]}>Size</Text>
              </View>
              {bids.map((lvl) => (
                <View key={`b-${lvl.price}`} style={{ overflow: 'hidden', position: 'relative', paddingVertical: 2 }}>
                  <View
                    style={{
                      backgroundColor: colors.up + '1E',
                      bottom: 0,
                      position: 'absolute',
                      right: 0,
                      top: 0,
                      width: `${Math.min(100, (lvl.cumSize / maxCum) * 100)}%`,
                    }}
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
                    <Text style={[text.micro, tabular, { color: colors.up }]}>{formatPerpPrice(lvl.price)}</Text>
                    <Text style={[text.micro, tabular, { color: colors.text }]}>{lvl.size.toFixed(2)}</Text>
                  </View>
                </View>
              ))}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Ask</Text>
                <Text style={[text.micro, { color: colors.textFaint }]}>Size</Text>
              </View>
              {asks.map((lvl) => (
                <View key={`a-${lvl.price}`} style={{ overflow: 'hidden', position: 'relative', paddingVertical: 2 }}>
                  <View
                    style={{
                      backgroundColor: colors.down + '1E',
                      bottom: 0,
                      left: 0,
                      position: 'absolute',
                      top: 0,
                      width: `${Math.min(100, (lvl.cumSize / maxCum) * 100)}%`,
                    }}
                  />
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
                    <Text style={[text.micro, tabular, { color: colors.down }]}>{formatPerpPrice(lvl.price)}</Text>
                    <Text style={[text.micro, tabular, { color: colors.text }]}>{lvl.size.toFixed(2)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )
      ) : trades.length === 0 ? (
        <Text style={[text.caption, { color: colors.textMuted }]}>No recent fills in the last 30m.</Text>
      ) : (
        <View style={{ gap: 6 }}>
          {trades.map((tr, i) => (
            <View key={`${tr.at}-${tr.price}-${i}`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.micro, tabular, { color: colors.text }]}>{formatPerpPrice(tr.price)}</Text>
              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{tr.size.toFixed(3)}</Text>
              <Text style={[text.micro, tabular, { color: colors.textFaint }]}>{ageLabel(tr.at)} ago</Text>
            </View>
          ))}
        </View>
      )}
    </GroupCard>
  )
}
