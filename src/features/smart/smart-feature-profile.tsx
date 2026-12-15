import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Alert, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFollows, useWalletProfile } from '@/features/smart/data-access/use-smart-money'
import { lateText } from '@/features/smart/ui/smart-ui-recent-buy'
import { ApiError } from '@/shared/api/client'
import type { WalletTrade } from '@/shared/api/types'
import { formatCompactUsd, formatUsd, shortAddress, timeAgo } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** S12 Wallet profile: how a smart wallet is doing, what it just traded, what it holds, and a way to follow it. */
export function SmartFeatureProfile({ address }: { address: string }) {
  const router = useRouter()
  const session = useStore($session)
  const profile = useWalletProfile(address)
  const { canFollow, following, max, toggle } = useFollows()
  const { gate, open: openGate } = useGuestGate()
  const data = profile.data
  const isFollowing = following.has(address)
  const name = data?.label ?? shortAddress(address)
  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  function onToggle() {
    if (!session || !canFollow) return openGate()
    if (!isFollowing && following.size >= max) {
      Alert.alert('Follow limit reached', `You can follow up to ${max} wallets. Unfollow one first.`)
      return
    }
    toggle.mutate(
      { follow: !isFollowing, wallet: address },
      { onError: (error) => Alert.alert("Couldn't update", error instanceof ApiError ? error.message : 'Try again.') },
    )
  }

  return (
    <Screen>
      {gate}
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: -12, minHeight: 56 }}>
        <BackButton onPress={back} />
        <Text numberOfLines={1} style={[text.headline, { color: colors.text, flex: 1 }]}>
          {name}
        </Text>
        <AppPressable
          accessibilityLabel={isFollowing ? 'Following, tap to unfollow' : 'Follow'}
          onPress={onToggle}
          style={{
            alignItems: 'center',
            backgroundColor: isFollowing ? colors.accentTint : 'transparent',
            borderColor: isFollowing ? colors.accent : colors.textFaint,
            borderRadius: radius.pill,
            borderWidth: 1,
            height: 36,
            justifyContent: 'center',
            minWidth: 92,
            paddingHorizontal: 12,
          }}
        >
          <Text style={[text.label, { color: isFollowing ? colors.accent : colors.text }]}>
            {isFollowing ? 'Following' : 'Follow'}
          </Text>
        </AppPressable>
      </View>

      {profile.isPending ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
          <PulseLoader color={colors.accent} />
          <Text style={[text.caption, { color: colors.textMuted }]}>Loading wallet…</Text>
        </View>
      ) : profile.isError || !data ? (
        <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {"Couldn't load this wallet"}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {profile.error instanceof ApiError ? profile.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void profile.refetch()} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          <View
            style={{ backgroundColor: colors.surface, borderRadius: radius.card, flexDirection: 'row', padding: 16 }}
          >
            <Stat
              label="All time profit"
              value={
                data.pnl
                  ? `${data.pnl.totalUsd >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(data.pnl.totalUsd))}`
                  : data.realizedPnlUsd === null
                    ? '—'
                    : `+${formatCompactUsd(data.realizedPnlUsd)}`
              }
            />
            <Stat
              label="In profit on"
              value={data.tokensTraded === null ? '—' : `${data.tokensInProfit} of ${data.tokensTraded}`}
            />
            <Stat label="Smart rank" value={data.rank === null ? '—' : `#${data.rank}`} />
          </View>
          {data.pnl30dUsd !== null ? (
            <View
              style={{ backgroundColor: colors.surface, borderRadius: radius.card, flexDirection: 'row', padding: 16 }}
            >
              <Stat
                label="30-day profit"
                value={`${data.pnl30dUsd >= 0 ? '+' : '−'}${formatCompactUsd(Math.abs(data.pnl30dUsd))}`}
              />
              <Stat label="Win rate" value={data.winPct === null ? '—' : `${data.winPct}%`} />
              <Stat label="Trades (30 d)" value={String(data.trades30d ?? '—')} />
            </View>
          ) : null}
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {data.pnl30dUsd !== null
              ? '30-day figures: realized profit from this wallet’s own trades (CoinGecko wallet trades). '
              : ''}
            {data.pnl
              ? 'All time profit on Solana (realized + unrealized) from CoinGecko wallet PnL.'
              : data.rank === null
                ? 'CoinGecko has no profit figure for this wallet yet.'
                : 'Profit is realized profit on today’s trending tokens, from CoinGecko beta data.'}
          </Text>

          <View style={{ gap: 8 }}>
            <Text style={[text.headline, { color: colors.text }]}>Recent trades</Text>
            {data.trades.length === 0 ? (
              <Text style={[text.body, { color: colors.textMuted }]}>
                No trades by this wallet in the tokens Pulse tracks in the last 24 hours.
              </Text>
            ) : (
              data.trades.map((trade, i) => (
                <TradeRow
                  key={`${trade.mint}-${trade.at}-${i}`}
                  onReview={() => router.push(ROUTES.review(trade.mint, trade.symbol, 20))}
                  onView={() => router.push(ROUTES.token(trade.mint))}
                  trade={trade}
                />
              ))
            )}
          </View>

          <View style={{ gap: 8 }}>
            <Text style={[text.headline, { color: colors.text }]}>Top holdings</Text>
            {data.holdings === null ? (
              <Text style={[text.body, { color: colors.textMuted }]}>Holdings are not available right now.</Text>
            ) : data.holdings.length === 0 ? (
              <Text style={[text.body, { color: colors.textMuted }]}>This wallet holds nothing worth showing.</Text>
            ) : (
              data.holdings.map((h) => (
                <View key={h.mint} style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 48 }}>
                  <Text style={[text.bodyStrong, { color: colors.text, flex: 1 }]}>{h.symbol}</Text>
                  <Text style={[text.body, tabular, { color: colors.textMuted }]}>{formatUsd(h.valueUsd)}</Text>
                </View>
              ))
            )}
          </View>

          <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
            Data by CoinGecko (beta) · updated {timeAgo(data.updatedAt)} · Not financial advice
          </Text>
        </ScrollView>
      )}
    </Screen>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[text.headline, tabular, { color: colors.text }]}>{value}</Text>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
    </View>
  )
}

function TradeRow({ onReview, onView, trade }: { onReview: () => void; onView: () => void; trade: WalletTrade }) {
  const buy = trade.kind === 'buy'
  const late = buy ? trade.latePct : null
  const lateColor =
    late === null ? colors.textMuted : late < 5 ? colors.up : late <= 20 ? colors.riskyFg : colors.dangerFg
  const soldMost = buy && trade.soldPct !== null && trade.soldPct > 50
  const danger = trade.label === 'danger'

  return (
    <View style={{ borderBottomColor: colors.hairline, borderBottomWidth: 1, gap: 8, paddingVertical: 12 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <TokenAvatar imageUrl={trade.imageUrl} size={40} symbol={trade.symbol} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>
            {buy ? 'Bought' : 'Sold'} {trade.symbol}
          </Text>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {formatCompactUsd(trade.amountUsd)} · {timeAgo(trade.at)}
          </Text>
        </View>
        <Text style={[text.label, { color: buy ? colors.up : colors.down }]}>{buy ? 'BUY' : 'SELL'}</Text>
      </View>
      {late !== null ? <Text style={[text.caption, { color: lateColor }]}>{lateText(late)}</Text> : null}
      {soldMost ? (
        <Text style={[text.caption, { color: colors.dangerFg }]}>They’ve already sold {trade.soldPct}% of this.</Text>
      ) : null}
      {buy ? (
        danger ? (
          <TextButton label="View token (marked Danger)" onPress={onView} />
        ) : (
          <PrimaryButton label="Review $20 buy" onPress={onReview} />
        )
      ) : null}
    </View>
  )
}
