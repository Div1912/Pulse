import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'

import { useExits } from '@/features/exits/data-access/use-exits'
import { $session } from '@/features/auth/session-store'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import type { TokenDetail } from '@/shared/api/types'
import { formatTokenAmount, formatUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/** "You hold" card with Sell half / Sell all. Shown only when the connected wallet holds this token. */
export function TokenPosition({ token }: { token: TokenDetail }) {
  const router = useRouter()
  const wallet = useStore($session)?.user.wallet ?? null
  const holding = usePortfolio(wallet).data?.holdings.find((h) => h.mint === token.mint)
  const exit = useExits().query.data?.exits.find((e) => e.mint === token.mint && e.status === 'active')
  if (!holding) return null

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 12, padding: 16 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.headline, { color: colors.text }]}>You hold</Text>
        <Text style={[text.headline, tabular, { color: colors.text }]}>{formatUsd(holding.valueUsd)}</Text>
      </View>
      <Text style={[text.caption, { color: colors.textMuted }]}>
        {formatTokenAmount(holding.balance)} {token.symbol}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <SellPill label="Sell half" onPress={() => router.push(ROUTES.sell(token.mint, token.symbol, 50))} />
        <SellPill label="Sell all" onPress={() => router.push(ROUTES.sell(token.mint, token.symbol, 100))} />
      </View>
      <AppPressable
        accessibilityLabel="Set exits"
        onPress={() => router.push(ROUTES.exits(token.mint, token.symbol))}
        style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 40 }}
      >
        <Text style={[text.body, { color: colors.textMuted }]}>
          {exit
            ? `Exit alerts: ${[
                exit.tpPct === null ? null : `TP +${exit.tpPct}%`,
                exit.slPct === null ? null : `SL −${exit.slPct}%`,
                exit.trailPct === null ? null : `Trail ${exit.trailPct}%`,
              ]
                .filter(Boolean)
                .join(' · ')}`
            : 'Exit alerts: none set'}
        </Text>
        <Text style={[text.label, { color: colors.accent }]}>{exit ? 'Edit' : 'Set exits'}</Text>
      </AppPressable>
    </View>
  )
}

function SellPill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <AppPressable
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderColor: colors.textFaint,
        borderRadius: radius.pill,
        borderWidth: 1,
        height: 44,
        justifyContent: 'center',
      }}
      wrapperStyle={{ flex: 1 }}
    >
      <Text style={[text.label, { color: colors.text }]}>{label}</Text>
    </AppPressable>
  )
}
