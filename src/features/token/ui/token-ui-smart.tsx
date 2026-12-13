import { useRouter } from 'expo-router'
import { Text, View } from 'react-native'

import { useSmartMoney } from '@/features/smart/data-access/use-smart-money'
import { lateText, tone } from '@/features/smart/ui/smart-ui-recent-buy'
import { formatCompactUsd, shortAddress, timeAgo } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'

/**
 * "Smart money" row of the token screen (PRODUCT §7.3): how many top wallets still hold this token and, when one of
 * them bought lately, the late meter: how far above their entry the price is now. Shown only when there is data.
 */
export function TokenSmart({ mint }: { mint: string }) {
  const router = useRouter()
  const data = useSmartMoney().data
  const held = data?.heldTokens.find((t) => t.mint === mint)
  const buy = data?.recentBuys.find((b) => b.mint === mint)
  if (!held && !buy) return null

  const t = buy ? tone(buy.latePct) : null

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 10, padding: 16 }}>
      <Text style={[text.headline, { color: colors.text }]}>Smart money</Text>
      {held ? (
        <Text style={[text.body, { color: colors.textMuted }]}>
          {held.smartHolders} top {held.smartHolders === 1 ? 'wallet holds' : 'wallets hold'} this token.
        </Text>
      ) : null}
      {buy && t ? (
        <AppPressable
          accessibilityLabel="Open wallet"
          onPress={() => router.push(ROUTES.wallet(buy.wallet))}
          style={{ gap: 8 }}
        >
          <Text style={[text.bodyStrong, { color: colors.text }]}>
            {buy.walletLabel ?? shortAddress(buy.wallet)} bought {formatCompactUsd(buy.amountUsd)} · {timeAgo(buy.at)}
          </Text>
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: t.bg,
              borderRadius: radius.pill,
              paddingHorizontal: 12,
              paddingVertical: 6,
            }}
          >
            <Text style={[text.label, { color: t.fg }]}>{lateText(buy.latePct)}</Text>
          </View>
          {buy.latePct > 20 ? (
            <Text style={[text.caption, { color: colors.dangerFg }]}>You would be buying their exit.</Text>
          ) : null}
        </AppPressable>
      ) : null}
      <Text style={[text.micro, { color: colors.textFaint }]}>
        Their average buy in the last 24 h vs the price now. Not financial advice.
      </Text>
    </View>
  )
}
