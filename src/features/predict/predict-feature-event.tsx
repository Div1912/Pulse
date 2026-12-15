import { useRouter } from 'expo-router'
import { ChevronDown, ChevronUp } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, ScrollView, Text, View } from 'react-native'

import { usePracticePredict } from '@/features/predict/data-access/practice-predict-api'
import { useGlobalEvent } from '@/features/predict/data-access/use-global'
import { cents, closesIn, yesShare } from '@/features/predict/ui/predict-ui-global'
import { PositionRow, TradeSheet } from '@/features/predict/ui/predict-ui-trade'
import { ApiError } from '@/shared/api/client'
import type { GlobalMarket } from '@/shared/api/types'
import { formatCompactUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'
import { Screen } from '@/shared/ui/screen'
import { TokenAvatar } from '@/shared/ui/token-avatar'

type Side = 'yes' | 'no'
const pct = (m: GlobalMarket) => {
  const s = yesShare(m)
  return s === null ? '—' : `${Math.round(s * 100)}%`
}

/** One global event: outcomes with their chance and Yes / No, your positions, and how it settles (on tap). */
export function PredictFeatureEvent({ id }: { id: string }) {
  const router = useRouter()
  const query = useGlobalEvent(id)
  const event = query.data?.event
  const practice = usePracticePredict()
  const { gate, open: openGate } = useGuestGate()
  const [trade, setTrade] = useState<{ market: GlobalMarket; side: Side } | null>(null)
  const [rulesOpen, setRulesOpen] = useState(false)
  const mine = (practice.query.data?.positions ?? []).filter((p) => p.eventId === id)
  const pick = (market: GlobalMarket, side: Side) => (practice.signedIn ? setTrade({ market, side }) : openGate())
  const back = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.predictHub))

  if (!event) {
    return (
      <Screen>
        <View style={{ justifyContent: 'center', marginLeft: -12, minHeight: 56 }}>
          <BackButton onPress={back} />
        </View>
        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          {query.isPending ? (
            <PulseLoader color={colors.accent} />
          ) : (
            <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
              {query.error instanceof ApiError ? query.error.message : "Couldn't load this event."}
            </Text>
          )}
        </View>
      </Screen>
    )
  }

  const markets = [...event.markets]
    .filter((m) => m.status === 'open' || m.result !== null)
    .sort((a, b) => (b.yesBuy ?? 0) - (a.yesBuy ?? 0))
  const single = markets.length === 1 ? markets[0] : null
  const meta = [
    event.isLive ? 'LIVE' : null,
    event.volumeUsd === null ? null : `${formatCompactUsd(event.volumeUsd)} vol`,
    closesIn(event.closeTime),
  ].filter(Boolean)
  const rules = markets.find((m) => m.rules)?.rules ?? null

  return (
    <Screen>
      <View style={{ justifyContent: 'center', marginLeft: -12, minHeight: 56 }}>
        <BackButton onPress={back} />
      </View>
      <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 14 }}>
          <TokenAvatar imageUrl={event.imageUrl} size={48} symbol={event.title} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[text.title, { color: colors.text }]}>{event.title}</Text>
            <Text style={[text.caption, { color: event.isLive ? colors.accent : colors.textMuted }]}>
              {meta.join(' · ')}
            </Text>
          </View>
        </View>

        {mine.length > 0 ? (
          <View style={{ gap: 10 }}>
            {mine.map((p) => (
              <PositionRow
                busy={practice.sell.isPending}
                key={p.id}
                onCashOut={() => practice.sell.mutate(p.id)}
                position={p}
              />
            ))}
            {practice.sell.error instanceof ApiError ? (
              <Text style={[text.caption, { color: colors.dangerFg }]}>{practice.sell.error.message}</Text>
            ) : null}
          </View>
        ) : null}

        {single ? (
          <SingleMarket market={single} onPick={pick} />
        ) : (
          <View
            style={{
              backgroundColor: colors.surface,
              borderColor: colors.hairline,
              borderRadius: 18,
              borderWidth: 1,
              paddingHorizontal: 16,
            }}
          >
            {markets.map((m, i) => (
              <OutcomeRow key={m.id} last={i === markets.length - 1} market={m} onPick={pick} />
            ))}
          </View>
        )}

        {rules || event.rulesUrl ? (
          <View style={{ gap: 8 }}>
            <AppPressable
              accessibilityLabel="How it settles"
              onPress={() => setRulesOpen((o) => !o)}
              style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}
            >
              <Text style={[text.label, { color: colors.textMuted }]}>How it settles</Text>
              {rulesOpen ? (
                <ChevronUp color={colors.textMuted} size={16} />
              ) : (
                <ChevronDown color={colors.textMuted} size={16} />
              )}
            </AppPressable>
            {rulesOpen ? (
              <>
                {rules ? <Text style={[text.caption, { color: colors.textMuted }]}>{rules}</Text> : null}
                {event.rulesUrl ? (
                  <Text
                    onPress={() => void Linking.openURL(event.rulesUrl as string)}
                    style={[text.caption, { color: colors.accent }]}
                  >
                    Full rules
                  </Text>
                ) : null}
              </>
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {trade ? (
        <TradeSheet
          cashUsd={practice.query.data?.cashUsd ?? null}
          eventId={event.id}
          key={`${trade.market.id}:${trade.side}`}
          market={trade.market}
          onBuy={(input) => practice.buy.mutateAsync(input)}
          onClose={() => setTrade(null)}
          side={trade.side}
        />
      ) : null}
      {gate}
    </Screen>
  )
}

function Result({ market }: { market: GlobalMarket }) {
  return (
    <Text style={[text.label, { color: colors.accent }]}>
      {market.result === 'yes' ? 'Settled YES' : market.result === 'no' ? 'Settled NO' : 'Closed'}
    </Text>
  )
}

/** A binary event: big chance, one bar, two full-width buttons. */
function SingleMarket({ market, onPick }: { market: GlobalMarket; onPick: (m: GlobalMarket, side: Side) => void }) {
  const share = yesShare(market)
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 18,
        borderWidth: 1,
        gap: 14,
        padding: 16,
      }}
    >
      <View style={{ alignItems: 'baseline', flexDirection: 'row', gap: 8 }}>
        <Text style={[text.titleXl, tabular, { color: colors.text }]}>{pct(market)}</Text>
        <Text style={[text.caption, { color: colors.textMuted }]}>chance of YES</Text>
      </View>
      <View
        style={{
          backgroundColor: 'rgba(248,98,116,0.35)',
          borderRadius: 4,
          flexDirection: 'row',
          height: 5,
          overflow: 'hidden',
        }}
      >
        <View style={{ backgroundColor: colors.up, flex: share ?? 0 }} />
        <View style={{ flex: share === null ? 1 : 1 - share }} />
      </View>
      {market.status === 'open' && market.result === null ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pill big market={market} onPick={onPick} side="yes" />
          <Pill big market={market} onPick={onPick} side="no" />
        </View>
      ) : (
        <Result market={market} />
      )}
    </View>
  )
}

/** One outcome of a multi-outcome event: name, chance, small Yes / No. */
function OutcomeRow({
  last,
  market,
  onPick,
}: {
  last: boolean
  market: GlobalMarket
  onPick: (m: GlobalMarket, side: Side) => void
}) {
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 10,
        minHeight: 64,
        paddingVertical: 10,
      }}
    >
      <Text numberOfLines={2} style={[text.bodyStrong, { color: colors.text, flex: 1 }]}>
        {market.title}
      </Text>
      <Text style={[text.bodyStrong, tabular, { color: colors.text, minWidth: 44, textAlign: 'right' }]}>
        {pct(market)}
      </Text>
      {market.status === 'open' && market.result === null ? (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Pill market={market} onPick={onPick} side="yes" />
          <Pill market={market} onPick={onPick} side="no" />
        </View>
      ) : (
        <Result market={market} />
      )}
    </View>
  )
}

function Pill({
  big,
  market,
  onPick,
  side,
}: {
  big?: boolean
  market: GlobalMarket
  onPick: (m: GlobalMarket, side: Side) => void
  side: Side
}) {
  const price = side === 'yes' ? market.yesBuy : market.noBuy
  const color = side === 'yes' ? colors.up : colors.down
  const label = big ? `${side === 'yes' ? 'Yes' : 'No'} ${cents(price)}` : side === 'yes' ? 'Yes' : 'No'
  return (
    <AppPressable
      accessibilityLabel={`Buy ${side === 'yes' ? 'YES' : 'NO'} ${cents(price)}`}
      disabled={price === null}
      onPress={() => onPick(market, side)}
      style={{
        alignItems: 'center',
        backgroundColor: side === 'yes' ? 'rgba(92,232,135,0.14)' : 'rgba(248,98,116,0.14)',
        borderRadius: radius.chip,
        height: big ? 48 : 36,
        justifyContent: 'center',
        opacity: price === null ? 0.4 : 1,
        paddingHorizontal: big ? 12 : 14,
      }}
      wrapperStyle={big ? { flex: 1 } : undefined}
    >
      <Text numberOfLines={1} style={[text.label, tabular, { color }]}>
        {label}
      </Text>
    </AppPressable>
  )
}
