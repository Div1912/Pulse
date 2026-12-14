import { Search } from 'lucide-react-native'
import { useState } from 'react'
import { FlatList, Text, TextInput, View } from 'react-native'
import { ScrollView } from 'react-native-gesture-handler'

import type { GlobalCategory } from '@/features/predict/data-access/global-api'
import { usePracticePredict } from '@/features/predict/data-access/practice-predict-api'
import { useGlobalEvents } from '@/features/predict/data-access/use-global'
import { EventCard } from '@/features/predict/ui/predict-ui-global'
import { PositionRow } from '@/features/predict/ui/predict-ui-trade'
import { ApiError } from '@/shared/api/client'
import type { GlobalFilter } from '@/shared/api/types'
import { colors, radius, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'

type Topic = { category: GlobalCategory | null; filter: GlobalFilter; id: string; label: string }

const TOPICS: readonly Topic[] = [
  { category: null, filter: 'trending', id: 'trending', label: 'Trending' },
  { category: null, filter: 'live', id: 'live', label: 'Live now' },
  { category: 'sports', filter: 'trending', id: 'sports', label: 'Sports' },
  { category: 'crypto', filter: 'trending', id: 'crypto', label: 'Crypto' },
  { category: 'politics', filter: 'trending', id: 'politics', label: 'Politics' },
  { category: 'esports', filter: 'trending', id: 'esports', label: 'Esports' },
  { category: 'economics', filter: 'trending', id: 'economics', label: 'Economy' },
  { category: 'tech', filter: 'trending', id: 'tech', label: 'Tech' },
  { category: 'culture', filter: 'trending', id: 'culture', label: 'Culture' },
  { category: null, filter: 'new', id: 'new', label: 'New' },
]

/** Global tab: real-world YES/NO events (sports, crypto, politics) with live odds, from Jupiter. */
export function PredictFeatureGlobal({ onOpen }: { onOpen?: (eventId: string) => void }) {
  const [topic, setTopic] = useState<Topic>(TOPICS[0] as Topic)
  const [q, setQ] = useState('')
  const query = useGlobalEvents({ category: topic.category, filter: topic.filter, q })
  const events = query.data?.events ?? []
  const error = query.error instanceof ApiError ? query.error : null
  const practice = usePracticePredict()
  const positions = practice.query.data?.positions ?? []

  return (
    <View style={{ flex: 1, gap: 12 }}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderRadius: radius.button,
          flexDirection: 'row',
          gap: 10,
          height: 46,
          paddingHorizontal: 14,
        }}
      >
        <Search color={colors.textMuted} size={18} />
        <TextInput
          accessibilityLabel="Search events"
          autoCorrect={false}
          onChangeText={setQ}
          placeholder="Search events"
          placeholderTextColor={colors.textFaint}
          returnKeyType="search"
          style={[text.body, { color: colors.text, flex: 1, height: 46 }]}
          value={q}
        />
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 8 }}
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
      >
        {TOPICS.map((t) => {
          const selected = t.id === topic.id && q.trim().length < 2
          return (
            <AppPressable
              accessibilityLabel={t.label}
              accessibilityState={{ selected }}
              key={t.id}
              onPress={() => {
                setQ('')
                setTopic(t)
              }}
              style={{
                backgroundColor: selected ? colors.accent : colors.surface,
                borderRadius: radius.chip,
                height: 36,
                justifyContent: 'center',
                paddingHorizontal: 14,
              }}
            >
              <Text style={[text.label, { color: selected ? colors.accentInk : colors.text }]}>{t.label}</Text>
            </AppPressable>
          )
        })}
      </ScrollView>

      {query.isPending ? (
        <View style={{ alignItems: 'center', marginTop: 24 }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : events.length === 0 ? (
        <Text style={[text.body, { color: colors.textMuted, marginTop: 24, textAlign: 'center' }]}>
          {error
            ? error.message
            : query.isError
              ? "Couldn't load events. Pull to try again."
              : q.trim().length >= 2
                ? 'No events match that search.'
                : 'No open events here right now.'}
        </Text>
      ) : (
        <FlatList
          contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
          data={events}
          keyExtractor={(e) => e.id}
          onRefresh={() => void query.refetch()}
          refreshing={query.isRefetching}
          renderItem={({ item }) => <EventCard event={item} onPress={onOpen ? () => onOpen(item.id) : undefined} />}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            positions.length > 0 ? (
              <View style={{ gap: 10, marginBottom: 4 }}>
                <Text
                  style={[text.headline, { color: colors.text }]}
                >{`Your practice bets (${positions.length})`}</Text>
                {positions.slice(0, 3).map((p) => (
                  <PositionRow key={p.id} onPress={onOpen ? () => onOpen(p.eventId) : undefined} position={p} />
                ))}
              </View>
            ) : undefined
          }
          ListFooterComponent={
            <Text style={[text.micro, { color: colors.textFaint, marginTop: 8, textAlign: 'center' }]}>
              Odds from Polymarket and Kalshi via Jupiter · prices are per $1 contract
            </Text>
          }
        />
      )}
    </View>
  )
}
