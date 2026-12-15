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
import { colors, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

const WRAPPED_SOL = 'So11111111111111111111111111111111111111112'
/** Same bar the server uses for "open for calls"; the call screen shows the server's own verdict. */
const MIN_LIQUIDITY = 100_000

type Tab = 'global' | 'pulse' | 'quick'
const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'global', label: 'Events' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'quick', label: 'Quick' },
]

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/**
 * Predict hub: real-world YES/NO markets, Pulse on-chain pools, and quick candle calls.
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
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: -12, minHeight: 50 }}>
        <BackButton onPress={back} />
        <Text style={[text.title, { color: colors.text }]}>Predict</Text>
      </View>

      {/* Clean obsidian segmented control */}
      <View
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: 14,
          borderWidth: 1,
          flexDirection: 'row',
          marginBottom: 14,
          padding: 3,
        }}
      >
        {TABS.map((item) => {
          const active = tab === item.id
          return (
            <AppPressable
              key={item.id}
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => setTab(item.id)}
              style={{
                alignItems: 'center',
                backgroundColor: active ? 'rgba(255,255,255,0.11)' : 'transparent',
                borderRadius: 11,
                justifyContent: 'center',
                minHeight: 36,
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text style={[text.label, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                {item.label}
              </Text>
            </AppPressable>
          )
        })}
      </View>

      {tab === 'pulse' ? (
        <PredictFeaturePulse />
      ) : tab === 'global' ? (
        <PredictFeatureGlobal onOpen={(id) => router.push(ROUTES.predictEvent(id))} />
      ) : (
        <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 28 }} showsVerticalScrollIndicator={false}>
          <AppPressable
            accessibilityLabel="Open weekly leaderboard"
            onPress={() => router.push(ROUTES.predictLeaderboard)}
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 18,
              borderWidth: 1,
              gap: 12,
              padding: 16,
            }}
          >
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Streak" value={stats ? String(stats.streak) : '—'} />
              <Stat label="Points" value={stats ? String(stats.weekPoints) : '—'} />
              {stats?.isSeeker ? (
                <Stat
                  label="Seeker rank"
                  value={stats.seekerRank === null ? '—' : `#${stats.seekerRank}`}
                  note={stats.seekerRank !== null ? `/${stats.seekerPlayers}` : null}
                />
              ) : (
                <Stat
                  label="Rank"
                  value={stats ? (stats.weekRank === null ? '—' : `#${stats.weekRank}`) : '—'}
                  note={stats && stats.weekRank !== null ? `/${stats.weekPlayers}` : null}
                />
              )}
            </View>
            <View
              style={{
                alignItems: 'center',
                borderTopColor: colors.hairline,
                borderTopWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: 10,
              }}
            >
              <Text style={[text.caption, { color: colors.textMuted }]}>Weekly leaderboard</Text>
              <ChevronRight color={colors.textFaint} size={16} />
            </View>
          </AppPressable>

          {!wallet ? (
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Sign in to call candles and track your streak.
            </Text>
          ) : null}

          {held.length > 0 ? (
            <Section title="Your tokens">
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: 18,
                  borderWidth: 1,
                  paddingHorizontal: 14,
                }}
              >
                {held.map((h, i) => (
                  <TokenRow
                    imageUrl={null}
                    key={h.mint}
                    last={i === held.length - 1}
                    onPress={() => open(h.mint, h.symbol)}
                    subtitle={`Hold ${formatUsd(h.valueUsd)}`}
                    symbol={h.symbol}
                  />
                ))}
              </View>
            </Section>
          ) : null}

          <Section title="Trending">
            {feed.isPending ? (
              <View style={{ alignItems: 'center', paddingVertical: 16 }}>
                <PulseLoader color={colors.accent} />
              </View>
            ) : hot.length === 0 ? (
              <Text style={[text.body, { color: colors.textMuted }]}>
                {feed.isError ? "Couldn't load tokens right now." : 'No trending tokens available right now.'}
              </Text>
            ) : (
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: 18,
                  borderWidth: 1,
                  paddingHorizontal: 14,
                }}
              >
                {hot.map((c, i) => (
                  <TokenRow
                    imageUrl={c.imageUrl}
                    key={c.mint}
                    last={i === hot.length - 1}
                    onPress={() => open(c.mint, c.symbol)}
                    subtitle={c.context}
                    symbol={c.symbol}
                  />
                ))}
              </View>
            )}
          </Section>

          <Section title="Recent calls">
            {!wallet ? (
              <Text style={[text.caption, { color: colors.textMuted }]}>Your recent calls will appear here.</Text>
            ) : me.isPending ? (
              <View style={{ alignItems: 'center', paddingVertical: 12 }}>
                <PulseLoader color={colors.accent} />
              </View>
            ) : (stats?.recent.length ?? 0) === 0 ? (
              <Text style={[text.caption, { color: colors.textMuted }]}>
                No calls yet. Pick a token above to call the next candle.
              </Text>
            ) : (
              <View
                style={{
                  backgroundColor: colors.surface,
                  borderColor: colors.hairline,
                  borderRadius: 18,
                  borderWidth: 1,
                  paddingHorizontal: 14,
                }}
              >
                {stats?.recent.map((call, i) => (
                  <ResultRow call={call} key={call.id} last={i === (stats?.recent.length ?? 1) - 1} />
                ))}
              </View>
            )}
          </Section>
        </ScrollView>
      )}
    </Screen>
  )
}

function Stat({ label, note, value }: { label: string; note?: string | null; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[text.title, tabular, { color: colors.text, fontSize: 24, lineHeight: 28 }]}>
        {value}
        {note ? <Text style={[text.caption, { color: colors.textFaint }]}>{note}</Text> : null}
      </Text>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
    </View>
  )
}

function Section({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[text.label, { color: colors.textMuted, paddingHorizontal: 2 }]}>{title}</Text>
      {children}
    </View>
  )
}

function TokenRow({
  imageUrl,
  last,
  onPress,
  subtitle,
  symbol,
}: {
  imageUrl: string | null
  last?: boolean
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
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 60,
        paddingVertical: 10,
      }}
    >
      <TokenAvatar imageUrl={imageUrl} size={36} symbol={symbol} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {symbol}
        </Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {subtitle}
        </Text>
      </View>
      <ChevronRight color={colors.textFaint} size={18} />
    </AppPressable>
  )
}

const RESULT = {
  lost: { color: colors.down, label: 'Wrong' },
  pending: { color: colors.textMuted, label: 'Open' },
  void: { color: colors.textMuted, label: 'Refunded' },
  won: { color: colors.up, label: 'Right' },
} as const

function ResultRow({ call, last }: { call: PredictCall; last?: boolean }) {
  const result = RESULT[call.outcome]
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 12,
        minHeight: 54,
        paddingVertical: 10,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
          {`${call.symbol} · ${call.direction === 'up' ? 'UP' : 'DOWN'} · ${call.tf}m`}
        </Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>
          {`${hhmm(call.candleOpen)} candle${call.note ? ` · ${call.note}` : ''}`}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={[text.bodyStrong, { color: result.color, fontSize: 13.5 }]}>{result.label}</Text>
        {call.points > 0 ? <Text style={[text.micro, tabular, { color: colors.up }]}>{`+${call.points}`}</Text> : null}
      </View>
    </View>
  )
}
