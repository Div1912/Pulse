import { Text, View } from 'react-native'

import { colors, radius, tabular, text } from '@/shared/tokens'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'

// Illustrations only. Tickers and numbers are made up (docs: "All tickers, prices and wallet names are made up").

const mockRows: readonly {
  change: string
  id: string
  label: SafetyLabel
  note: string
  price: string
  symbol: string
  up: boolean
}[] = [
  {
    change: '+38%',
    id: 'kite',
    label: 'Safe',
    note: '3 smart wallets bought',
    price: '$0.0421',
    symbol: 'KITE',
    up: true,
  },
  { change: '+71%', id: 'frog', label: 'Risky', note: 'Top 10 hold 58%', price: '$0.0037', symbol: 'FROG', up: true },
  {
    change: '+240%',
    id: 'orbit',
    label: 'Danger',
    note: 'Liquidity down 35%',
    price: '$0.0984',
    symbol: 'ORBIT',
    up: true,
  },
]

function Card({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, overflow: 'hidden', width: '100%' }}>
      {children}
    </View>
  )
}

export function FeedVisual() {
  return (
    <Card>
      {mockRows.map((row, index) => (
        <View
          key={row.id}
          style={{
            alignItems: 'center',
            borderTopColor: colors.hairline,
            borderTopWidth: index === 0 ? 0 : 1,
            flexDirection: 'row',
            gap: 12,
            padding: 16,
          }}
        >
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface3,
              borderRadius: 22,
              height: 44,
              justifyContent: 'center',
              width: 44,
            }}
          >
            <Text style={[text.label, { color: colors.text }]}>{row.symbol[0]}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[text.bodyStrong, { color: colors.text }]}>{row.symbol}</Text>
            <Text style={[text.body, tabular, { color: colors.textMuted }]}>{row.price}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <Text style={[text.label, tabular, { color: row.up ? colors.up : colors.down }]}>{row.change}</Text>
            <SafetyPill label={row.label} />
          </View>
        </View>
      ))}
      <Text style={[text.caption, { color: colors.textMuted, paddingBottom: 14, paddingHorizontal: 16 }]}>
        Safe · Risky · Danger, checked before you buy
      </Text>
    </Card>
  )
}

export function AlertVisual() {
  return (
    <Card>
      <View style={{ gap: 6, padding: 16 }}>
        <Text style={[text.micro, { color: colors.textMuted, letterSpacing: 0.6 }]}>PULSE · NOW</Text>
        <Text style={[text.headline, tabular, { color: colors.text }]}>ORBIT −18% in 20 min</Text>
        <Text style={[text.body, tabular, { color: colors.textMuted }]}>Liquidity pulled 35% · you hold $40</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.surface2,
              borderRadius: radius.pill,
              flex: 1,
              height: 44,
              justifyContent: 'center',
            }}
          >
            <Text style={[text.label, { color: colors.text }]}>Sell all</Text>
          </View>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.accentTint,
              borderColor: colors.accent,
              borderRadius: radius.pill,
              borderWidth: 1.5,
              flex: 1,
              height: 44,
              justifyContent: 'center',
            }}
          >
            <Text style={[text.label, { color: colors.accent }]}>Sell half</Text>
          </View>
        </View>
      </View>
      <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, padding: 16 }}>
        <Text style={[text.caption, { color: colors.textMuted }]}>Set when you buy</Text>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[text.body, { color: colors.text }]}>Take-profit</Text>
          <Text style={[text.label, tabular, { color: colors.accent }]}>+50%</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[text.body, { color: colors.text }]}>Stop-loss</Text>
          <Text style={[text.label, tabular, { color: colors.accent }]}>−20%</Text>
        </View>
      </View>
    </Card>
  )
}

export function CallVisual() {
  return (
    <Card>
      <View style={{ gap: 14, padding: 16 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[text.headline, { color: colors.text }]}>Predict KITE</Text>
          <View
            style={{
              backgroundColor: colors.accentTint,
              borderRadius: radius.pill,
              paddingHorizontal: 12,
              paddingVertical: 4,
            }}
          >
            <Text style={[text.label, tabular, { color: colors.accent }]}>Streak 6</Text>
          </View>
        </View>
        <Text style={[text.body, tabular, { color: colors.textMuted }]}>Next 5-min candle starts in 0:41</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.accent,
              borderRadius: radius.button,
              flex: 1,
              height: 52,
              justifyContent: 'center',
            }}
          >
            <Text style={[text.button, { color: colors.accentInk }]}>UP</Text>
          </View>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: colors.dangerBg,
              borderRadius: radius.button,
              flex: 1,
              height: 52,
              justifyContent: 'center',
            }}
          >
            <Text style={[text.button, { color: colors.dangerFg }]}>DOWN</Text>
          </View>
        </View>
        <Text style={[text.caption, { color: colors.textMuted }]}>Points only · nothing to buy</Text>
      </View>
    </Card>
  )
}
