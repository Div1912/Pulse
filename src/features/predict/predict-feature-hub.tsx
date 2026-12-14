import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { useFeed } from '@/features/feed/data-access/use-feed'
import { usePortfolio } from '@/features/portfolio/data-access/use-portfolio'
import { usePredictMe } from '@/features/predict/data-access/use-predict'
import { PredictFeatureGlobal } from '@/features/predict/predict-feature-global'
import { PredictFeaturePulse } from '@/features/predict/predict-feature-pulse'
import type { PredictCall } from '@/shared/api/types'
import { formatUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
/** Same bar the server uses for "open for calls"; the call screen shows the server's own verdict. */
const MIN_LIQUIDITY = 100_000

type Tab = 'global' | 'pulse' | 'quick'
const TABS: readonly Choice<Tab>[] = [
  { id: 'global', label: 'Events', value: 'global' },
  { id: 'pulse', label: 'Pulse', value: 'pulse' },
  { id: 'quick', label: 'Quick Calls', value: 'quick' },
]

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/**
 * T2 Predict hub. Events: real-world YES/NO markets with live odds. Quick Calls: your streak and points, tokens to
 * call, and how your last calls went (points only).
 */
export function PredictFeatureHub() {
  const router = useRouter()
  const session = useStore($session)
  const wallet = session && !session.user.local ? session.user.wallet : null
  const me = usePredictMe()
  const portfolio = usePortfolio(wallet)
  const feed = useFeed('trending')

  const held = (portfolio.data?.holdings ?? []).filter((h) => h.mint !== WRAPPED_SOL && h.valueUsd >= 1).slice(0, 5)
  const hot = (feed.data?.cards ?? [])
    .filter((c) => c.label !== 'danger' && (c.liquidityUsd ?? 0) >= MIN_LIQUIDITY)
    .slice(0, 8)
  const open = (mint: string, symbol: string) => router.push(ROUTES.predict(mint, symbol))
  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))
  const stats = me.data
  const [tab, setTab] = useState<Tab>('global')

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: -12, minHeight: 56 }}>
        <BackButton onPress={back} />
        <Text style={[text.headline, { color: colors.text }]}>Predict</Text>
      </View>
      <View style={{ marginBottom: 12 }}>
        <ChoiceChips choices={TABS} onChange={setTab} value={tab} />
      </View>

      {tab === 'pulse' ? (
        <PredictFeaturePulse />
      ) : tab === 'global' ? (
        <PredictFeatureGlobal onOpen={(id) => router.push(ROUTES.predictEvent(id))} />
      ) : (
        <ScrollView contentContainerStyle={{ gap: 24, paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
          <AppPressable
            accessibilityLabel="Open weekly leaderboard"
            onPress={() => router.push(ROUTES.predictLeaderboard)}
            style={{ backgroundColor: colors.surface, borderRadius: radius.card, flexDirection: 'row', padding: 16 }}
          >
            <Stat label="Streak" value={stats ? String(stats.streak) : '—'} />
            <Stat label="Points this week" value={stats ? String(stats.weekPoints) : '—'} />
            {stats?.isSeeker ? (
              <Stat
                label="Weekly rank (Seeker)"
                value={stats.seekerRank === null ? '—' : `#${stats.seekerRank}`}
                note={stats.seekerRank !== null ? `of ${stats.seekerPlayers}` : null}
              />
            ) : (
              <Stat
                label="Weekly rank"
                value={stats ? (stats.weekRank === null ? '—' : `#${stats.weekRank}`) : '—'}
                note={stats && stats.weekRank !== null ? `of ${stats.weekPlayers}` : null}
              />
            )}
          </AppPressable>
          <Text style={[text.caption, { color: colors.accent, marginTop: -16 }]}>See the weekly top 50</Text>
          {!wallet ? (
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Connect your wallet to make calls and keep a streak.
            </Text>
          ) : null}

          {held.length > 0 ? (
            <Section title="Your tokens">
              {held.map((h) => (
                <TokenRow
                  imageUrl={null}
                  key={h.mint}
                  onPress={() => open(h.mint, h.symbol)}
                  subtitle={`You hold ${formatUsd(h.valueUsd)}`}
                  symbol={h.symbol}
                />
              ))}
            </Section>
          ) : null}

          <Section title="Hot to call">
            {feed.isPending ? (
              <View style={{ alignItems: 'center', paddingVertical: 12 }}>
                <PulseLoader color={colors.accent} />
              </View>
            ) : hot.length === 0 ? (
              <Text style={[text.body, { color: colors.textMuted }]}>
                {feed.isError ? "Couldn't load tokens right now." : 'No trending token has enough liquidity right now.'}
              </Text>
            ) : (
              hot.map((c) => (
                <TokenRow
                  imageUrl={c.imageUrl}
                  key={c.mint}
                  onPress={() => open(c.mint, c.symbol)}
                  subtitle={c.context}
                  symbol={c.symbol}
                />
              ))
            )}
          </Section>

          <Section title="Recent calls">
            {!wallet ? (
              <Text style={[text.body, { color: colors.textMuted }]}>Your results will show up here.</Text>
            ) : me.isPending ? (
              <View style={{ alignItems: 'center', paddingVertical: 12 }}>
                <PulseLoader color={colors.accent} />
              </View>
            ) : (stats?.recent.length ?? 0) === 0 ? (
              <Text style={[text.body, { color: colors.textMuted }]}>
                No calls yet. Pick a token above and call the next candle.
              </Text>
            ) : (
              stats?.recent.map((call) => <ResultRow call={call} key={call.id} />)
            )}
          </Section>

          <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
            Points only · nothing to buy · can&apos;t be cashed out · Data by CoinGecko
          </Text>
        </ScrollView>
      )}
    </Screen>
  )
}

function Stat({ label, note, value }: { label: string; note?: string | null; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[text.titleXl, tabular, { color: colors.text }]}>{value}</Text>
      <Text style={[text.caption, { color: colors.textMuted }]}>{note ? `${label} · ${note}` : label}</Text>
    </View>
  )
}

function Section({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[text.headline, { color: colors.text }]}>{title}</Text>
      {children}
    </View>
  )
}

function TokenRow({
  imageUrl,
  onPress,
  subtitle,
  symbol,
}: {
  imageUrl: string | null
  onPress: () => void
  subtitle: string
  symbol: string
}) {
  return (
    <AppPressable
      accessibilityLabel={`Predict ${symbol}`}
      onPress={onPress}
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 14,
        minHeight: 64,
        paddingVertical: 10,
      }}
    >
      <TokenAvatar imageUrl={imageUrl} symbol={symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {subtitle}
        </Text>
      </View>
      <ChevronRight color={colors.textFaint} size={20} />
    </AppPressable>
  )
}

const RESULT = {
  lost: { color: colors.down, label: 'Wrong' },
  pending: { color: colors.textMuted, label: 'Waiting' },
  void: { color: colors.textMuted, label: 'Refunded' },
  won: { color: colors.up, label: 'Right' },
} as const

function ResultRow({ call }: { call: PredictCall }) {
  const result = RESULT[call.outcome]
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 56,
        paddingVertical: 8,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>
          {call.symbol} · {call.direction === 'up' ? 'UP' : 'DOWN'} · {call.tf} min
        </Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>
          {hhmm(call.candleOpen)} candle{call.note ? ` · ${call.note}` : ''}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[text.bodyStrong, { color: result.color }]}>{result.label}</Text>
        {call.points > 0 ? <Text style={[text.caption, tabular, { color: colors.up }]}>+{call.points}</Text> : null}
      </View>
    </View>
  )
}
