import { FlashList } from '@shopify/flash-list'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { useLeaderboard } from '@/features/predict/data-access/use-predict'
import { ApiError } from '@/shared/api/client'
import type { PredictLeaderboardEntry } from '@/shared/api/types'
import { shortAddress } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'

const day = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' })

/**
 * Weekly leaderboard: top 50 by points, your own place pinned below. Points only. Seeker owners (Genesis Token or
 * `.skr` name) by default, the plan's weekly Seeker rank; "All players" shows everyone.
 */
export function PredictFeatureLeaderboard() {
  const router = useRouter()
  const [scope, setScope] = useState<'seeker' | 'all'>('seeker')
  const board = useLeaderboard(scope)
  const data = board.data
  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.predictHub))
  const meInList = data?.me ? data.entries.some((e) => e.wallet === data.me?.wallet) : false

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: -12, minHeight: 56 }}>
        <BackButton onPress={back} />
        <Text style={[text.headline, { color: colors.text }]}>Weekly top 50</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 12 }}>
        <ScopeChip active={scope === 'seeker'} label="Seeker" onPress={() => setScope('seeker')} />
        <ScopeChip active={scope === 'all'} label="All players" onPress={() => setScope('all')} />
      </View>

      {board.isPending ? (
        <Centered>
          <PulseLoader color={colors.accent} />
        </Centered>
      ) : board.isError || !data ? (
        <Centered>
          <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
            {"Couldn't load the leaderboard"}
          </Text>
          <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
            {board.error instanceof ApiError ? board.error.message : 'Please try again.'}
          </Text>
          <TextButton label="Try again" onPress={() => void board.refetch()} />
        </Centered>
      ) : (
        <>
          <Text style={[text.caption, { color: colors.textMuted, paddingBottom: 8 }]}>
            {day(data.weekStart)} – {day(data.weekEnd - 1)} · resets Monday 00:00 IST · {data.players}{' '}
            {data.players === 1 ? 'player' : 'players'}
          </Text>
          <View style={{ flex: 1 }}>
            <FlashList
              ListEmptyComponent={
                <Text style={[text.body, { color: colors.textMuted, paddingTop: 24, textAlign: 'center' }]}>
                  {scope === 'seeker'
                    ? 'No Seeker owner has scored this week yet. Seeker rank counts wallets with a Genesis Token or a .skr name.'
                    : 'No one has scored this week yet. Make a call and be first.'}
                </Text>
              }
              ListFooterComponent={
                <Text style={[text.micro, { color: colors.textFaint, paddingTop: 16, textAlign: 'center' }]}>
                  Points only · can&apos;t be cashed out · accuracy shows after 10 calls
                </Text>
              }
              data={data.entries}
              keyExtractor={(e) => e.wallet}
              renderItem={({ item }) => <Row entry={item} mine={item.wallet === data.me?.wallet} />}
              showsVerticalScrollIndicator={false}
            />
          </View>
          {data.me && !meInList ? (
            <View style={{ paddingTop: 8 }}>
              <Row entry={data.me} mine />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  )
}

function Row({ entry, mine }: { entry: PredictLeaderboardEntry; mine: boolean }) {
  const top = entry.rank <= 3
  return (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: mine ? colors.accentTint : 'transparent',
        borderBottomColor: colors.hairline,
        borderBottomWidth: mine ? 0 : 1,
        borderRadius: mine ? radius.card : 0,
        flexDirection: 'row',
        gap: 12,
        minHeight: 60,
        paddingHorizontal: mine ? 12 : 0,
        paddingVertical: 8,
      }}
    >
      <Text style={[text.bodyStrong, tabular, { color: top ? colors.accent : colors.textFaint, width: 32 }]}>
        {entry.rank}
      </Text>
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={1} style={[text.bodyStrong, { color: colors.text }]}>
          {mine ? 'You' : (entry.label ?? shortAddress(entry.wallet))}
        </Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>
          {entry.accuracyPct === null ? `${entry.calls} calls` : `${entry.accuracyPct}% right · ${entry.calls} calls`}
        </Text>
      </View>
      <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{entry.points}</Text>
    </View>
  )
}

function ScopeChip({ active, label, onPress }: { active: boolean; label: string; onPress: () => void }) {
  return (
    <AppPressable
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        backgroundColor: active ? colors.accentTint : colors.surface,
        borderRadius: radius.pill,
        paddingHorizontal: 14,
        paddingVertical: 8,
      }}
    >
      <Text style={[text.label, { color: active ? colors.accent : colors.textMuted }]}>{label}</Text>
    </AppPressable>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center', paddingHorizontal: 12 }}>
      {children}
    </View>
  )
}
