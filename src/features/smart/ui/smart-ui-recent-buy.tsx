import { Text, View } from 'react-native'

import type { SmartBuy } from '@/shared/api/types'
import { formatCompactUsd, shortAddress, timeAgo } from '@/shared/format'
import { colors, radius, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** Late meter colours: under 5 % green, 5–20 % amber, over 20 % red (PRODUCT §7.3). */
export function tone(pct: number) {
  return pct < 5
    ? { bg: colors.accentTint, fg: colors.up }
    : pct <= 20
      ? { bg: colors.riskyBg, fg: colors.riskyFg }
      : { bg: colors.dangerBg, fg: colors.dangerFg }
}

export function lateText(pct: number) {
  const rounded = Math.round(Math.abs(pct))
  if (rounded === 0) return 'At their entry'
  return `${rounded}% ${pct > 0 ? 'above' : 'below'} entry`
}

/**
 * "Recent smart trade": who bought what, how late you would be, and a way in (plan §05: "Copy $20" and "Alert me",
 * which follows the wallet so its next buy arrives as an alert).
 */
export function RecentBuyCard({
  alerting,
  buy,
  onAlert,
  onReview,
  onView,
}: {
  alerting: boolean
  buy: SmartBuy
  onAlert: () => void
  onReview: () => void
  onView: () => void
}) {
  const t = tone(buy.latePct)
  const danger = buy.label === 'danger'

  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 12, padding: 16 }}>
      <Text style={[text.headline, { color: colors.text }]}>Recent smart trade</Text>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <TokenAvatar imageUrl={buy.imageUrl} size={44} symbol={buy.symbol} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>
            {buy.walletLabel ?? shortAddress(buy.wallet)} bought {buy.symbol}
          </Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {formatCompactUsd(buy.amountUsd)} · {timeAgo(buy.at)}
          </Text>
        </View>
      </View>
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
      {buy.soldPct > 50 ? (
        <Text style={[text.caption, { color: colors.dangerFg }]}>
          They’ve already sold {buy.soldPct}% of what they bought. Copying now means buying while they leave.
        </Text>
      ) : null}
      <Text style={[text.micro, { color: colors.textFaint }]}>
        Their average buy in the last 24 h vs the price now. Not financial advice.
      </Text>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {danger ? (
          <PrimaryButton label="View (Danger)" onPress={onView} style={{ flex: 1 }} />
        ) : (
          <PrimaryButton label="Copy $20" onPress={onReview} style={{ flex: 1 }} />
        )}
        <SecondaryButton label={alerting ? 'Alerts on ✓' : 'Alert me'} onPress={onAlert} style={{ flex: 1 }} />
      </View>
    </View>
  )
}
