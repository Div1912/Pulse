import { Search, X } from 'lucide-react-native'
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
  { category: null, filter: 'live', id: 'live', label: 'Live' },
  { category: 'sports', filter: 'trending', id: 'sports', label: 'Sports' },
  { category: 'crypto', filter: 'trending', id: 'crypto', label: 'Crypto' },
  { category: 'politics', filter: 'trending', id: 'politics', label: 'Politics' },
  { category: 'esports', filter: 'trending', id: 'esports', label: 'Esports' },
  { category: 'economics', filter: 'trending', id: 'economics', label: 'Economy' },
  { category: 'tech', filter: 'trending', id: 'tech', label: 'Tech' },
  { category: 'culture', filter: 'trending', id: 'culture', label: 'Culture' },
  { category: null, filter: 'new', id: 'new', label: 'New' },
]

/** Events tab: real-world YES/NO markets with live odds. */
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
          borderColor: colors.hairline,
          borderRadius: 14,
          borderWidth: 1,
          flexDirection: 'row',
          gap: 10,
          height: 44,
          paddingHorizontal: 13,
        }}
      >
        <Search color={colors.textFaint} size={17} />
        <TextInput
          accessibilityLabel="Search events"
          autoCorrect={false}
          onChangeText={setQ}
          placeholder="Search markets"
          placeholderTextColor={colors.textFaint}
          returnKeyType="search"
          style={[text.body, { color: colors.text, flex: 1, height: 44 }]}
          value={q}
        />
        {q.length > 0 ? (
          <AppPressable accessibilityLabel="Clear search" onPress={() => setQ('')} style={{ padding: 4 }}>
            <X color={colors.textMuted} size={15} />
          </AppPressable>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={{ gap: 6 }}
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
                backgroundColor: selected ? 'rgba(255,255,255,0.12)' : colors.surface,
                borderColor: selected ? 'rgba(255,255,255,0.2)' : colors.hairline,
                borderRadius: radius.pill,
                borderWidth: 1,
                height: 34,
                justifyContent: 'center',
                paddingHorizontal: 13,
              }}
            >
              <Text style={[text.micro, { color: selected ? colors.text : colors.textMuted, fontWeight: '600' }]}>
                {t.label}
              </Text>
            </AppPressable>
          )
        })}
      </ScrollView>

      {query.isPending ? (
        <View style={{ alignItems: 'center', marginTop: 28 }}>
          <PulseLoader color={colors.accent} />
        </View>
      ) : events.length === 0 ? (
        <Text style={[text.body, { color: colors.textMuted, marginTop: 28, textAlign: 'center' }]}>
          {error
            ? error.message
            : query.isError
              ? "Couldn't load markets. Pull to retry."
              : q.trim().length >= 2
                ? 'No markets match that search.'
                : 'No open markets right now.'}
        </Text>
      ) : (
        <FlatList
          contentContainerStyle={{ gap: 10, paddingBottom: 28 }}
          data={events}
          keyExtractor={(e) => e.id}
          onRefresh={() => void query.refetch()}
          refreshing={query.isRefetching}
          renderItem={({ item }) => <EventCard event={item} onPress={onOpen ? () => onOpen(item.id) : undefined} />}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            positions.length > 0 ? (
              <View style={{ gap: 8, marginBottom: 4 }}>
                <Text style={[text.label, { color: colors.textMuted, paddingHorizontal: 2 }]}>
                  {`Open positions (${positions.length})`}
                </Text>
                {positions.slice(0, 3).map((p) => (
                  <PositionRow key={p.id} onPress={onOpen ? () => onOpen(p.eventId) : undefined} position={p} />
                ))}
              </View>
            ) : undefined
          }
        />
      )}
    </View>
  )
}
