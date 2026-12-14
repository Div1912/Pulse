import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Alert, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFollows, useSmartMoney } from '@/features/smart/data-access/use-smart-money'
import { RecentBuyCard } from '@/features/smart/ui/smart-ui-recent-buy'
import { WalletRow } from '@/features/smart/ui/smart-ui-wallet-row'
import { ApiError } from '@/shared/api/client'
import { formatCompactUsd, formatUsdPrice } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { TextButton } from '@/shared/ui/button'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** T3 content, shared by the Smart Money tab and Discover's "Smart money" tab (D-22). */
export function SmartMoneyContent() {
  const router = useRouter()
  const session = useStore($session)
  const smart = useSmartMoney()
  const { canFollow, following, max, toggle } = useFollows()
  const { gate, open: openGate } = useGuestGate()

  function onToggle(wallet: string) {
    if (!session || !canFollow) return openGate()
    const follow = !following.has(wallet)
    if (follow && following.size >= max) {
      Alert.alert('Follow limit reached', `You can follow up to ${max} wallets. Unfollow one first.`)
      return
    }
    toggle.mutate(
      { follow, wallet },
      { onError: (error) => Alert.alert("Couldn't update", error instanceof ApiError ? error.message : 'Try again.') },
    )
  }

  if (smart.isPending) {
    return (
      <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
        <PulseLoader color={colors.accent} />
        <Text style={[text.caption, { color: colors.textMuted }]}>Finding top wallets…</Text>
      </View>
    )
  }

  if (smart.isError || !smart.data) {
    return (
      <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
        <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
          {"Couldn't load smart money"}
        </Text>
        <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
          {smart.error instanceof ApiError ? smart.error.message : 'Please try again.'}
        </Text>
        <TextButton label="Try again" onPress={() => void smart.refetch()} />
      </View>
    )
  }

  const { heldTokens, recentBuys, tokensChecked, topPredictors, updatedAt, wallets } = smart.data
  // A followed wallet's newest buy comes first; with no follows, the newest buy by any ranked wallet.
  const featured = recentBuys.find((buy) => following.has(buy.wallet)) ?? recentBuys[0] ?? null

  return (
    <>
      {gate}
      <ScrollView
        contentContainerStyle={{ gap: 16, paddingBottom: 16, paddingTop: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: 16 }}>
          <View style={{ alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>Top smart wallets</Text>
            <Text style={[text.micro, { color: colors.textFaint }]}>beta</Text>
          </View>
          <Text style={[text.caption, { color: colors.textMuted, paddingBottom: 8 }]}>
            {wallets.some((w) => w.pnl30dUsd !== null)
              ? 'Ranked by real 30-day profit'
              : 'Realized profit on today’s trending tokens'}
          </Text>
          {wallets.length === 0 ? (
            <Text style={[text.body, { color: colors.textMuted, paddingVertical: 12 }]}>
              No wallet stands out right now. Check back later.
            </Text>
          ) : (
            wallets.map((wallet, index) => (
              <WalletRow
                address={wallet.address}
                caption={
                  wallet.winPct !== null && wallet.trades30d !== null
                    ? `${wallet.winPct}% win · ${wallet.trades30d} trades`
                    : `Profit on ${wallet.tokensInProfit} of ${wallet.tokensTraded} ${wallet.tokensTraded === 1 ? 'token' : 'tokens'}`
                }
                following={following.has(wallet.address)}
                key={wallet.address}
                label={wallet.label}
                onOpen={() => router.push(ROUTES.wallet(wallet.address))}
                onToggle={() => onToggle(wallet.address)}
                rank={index + 1}
                value={`+${formatCompactUsd(wallet.pnl30dUsd ?? wallet.realizedPnlUsd)}`}
              />
            ))
          )}
        </View>

        {featured ? (
          <RecentBuyCard
            alerting={following.has(featured.wallet)}
            buy={featured}
            onAlert={() => onToggle(featured.wallet)}
            onReview={() => router.push(ROUTES.review(featured.mint, featured.symbol, 20))}
            onView={() => router.push(ROUTES.token(featured.mint))}
          />
        ) : null}

        {topPredictors.length > 0 ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: 16 }}>
            <Text style={[text.headline, { color: colors.text }]}>Top predictors this week</Text>
            <Text style={[text.caption, { color: colors.textMuted, paddingBottom: 8 }]}>
              Pulse traders who called the candles best · points only
            </Text>
            {topPredictors.map((p) => (
              <WalletRow
                address={p.wallet}
                caption={
                  p.accuracyPct !== null ? `${p.accuracyPct}% right · ${p.calls} calls` : `${p.calls} calls this week`
                }
                following={following.has(p.wallet)}
                key={p.wallet}
                label={p.label}
                onOpen={() => router.push(ROUTES.wallet(p.wallet))}
                onToggle={() => onToggle(p.wallet)}
                rank={p.rank}
                value={`${p.points} pts`}
                valueColor={colors.text}
              />
            ))}
            <TextButton label="Full leaderboard" onPress={() => router.push(ROUTES.predictLeaderboard)} />
          </View>
        ) : null}

        {heldTokens.length > 0 ? (
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: 16 }}>
            <Text style={[text.headline, { color: colors.text }]}>Held by smart wallets</Text>
            <Text style={[text.caption, { color: colors.textMuted, paddingBottom: 8 }]}>
              Tokens these wallets still hold
            </Text>
            {heldTokens.map((token) => (
              <AppPressable
                key={token.mint}
                onPress={() => router.push(ROUTES.token(token.mint))}
                style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 64 }}
              >
                <TokenAvatar imageUrl={token.imageUrl} size={44} symbol={token.symbol} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[text.bodyStrong, { color: colors.text }]}>{token.symbol}</Text>
                  <Text style={[text.caption, { color: colors.textMuted }]}>
                    {token.smartHolders} smart {token.smartHolders === 1 ? 'wallet holds' : 'wallets hold'} this
                  </Text>
                </View>
                <Text style={[text.body, tabular, { color: colors.textMuted }]}>{formatUsdPrice(token.priceUsd)}</Text>
              </AppPressable>
            ))}
          </View>
        ) : null}

        <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
          Profit data by CoinGecko (beta) · from {tokensChecked} tokens ·{' '}
          {new Date(updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </Text>
      </ScrollView>
    </>
  )
}
