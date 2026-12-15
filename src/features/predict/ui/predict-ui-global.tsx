import { Text, View } from 'react-native'

import type { GlobalEvent, GlobalMarket } from '@/shared/api/types'
import { formatCompactUsd } from '@/shared/format'
import { colors, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { TokenAvatar } from '@/shared/ui/token-avatar'

/** "Closes in 2h 15m" / "Closed". */
export function closesIn(ms: number | null, now = Date.now()) {
  if (ms === null) return null
  const left = ms - now
  if (left <= 0) return 'Closed'
  const m = Math.floor(left / 60_000)
  if (m < 60) return `Closes in ${Math.max(m, 1)}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `Closes in ${h}h ${m % 60}m`
  return `Closes in ${Math.floor(h / 24)}d`
}

/** Cents label for a 0–1 dollar price: 0.64 → "64¢". */
export const cents = (price: number | null) => (price === null ? '—' : `${Math.round(price * 100)}¢`)

/** YES share of the bar from the buy prices (they rarely add to exactly 1 because of the spread). */
export function yesShare(m: GlobalMarket) {
  if (m.yesBuy === null && m.noBuy === null) return null
  if (m.yesBuy !== null && m.noBuy !== null && m.yesBuy + m.noBuy > 0) return m.yesBuy / (m.yesBuy + m.noBuy)
  return m.yesBuy ?? (m.noBuy === null ? null : 1 - m.noBuy)
}

export function ProbabilityBar({ market }: { market: GlobalMarket }) {
  const share = yesShare(market)
  const pct = share === null ? null : Math.round(share * 100)
  return (
    <View style={{ gap: 6 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.micro, tabular, { color: colors.up, fontWeight: '600' }]}>
          {pct === null ? 'No price' : `Yes ${pct}%`}
        </Text>
        {pct !== null ? (
          <Text style={[text.micro, tabular, { color: colors.down, fontWeight: '600' }]}>{`No ${100 - pct}%`}</Text>
        ) : null}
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
        <View style={{ backgroundColor: share === null ? colors.surface2 : colors.up, flex: share ?? 1 }} />
        {share === null ? null : <View style={{ flex: 1 - share }} />}
      </View>
    </View>
  )
}

/** Open markets first, then by the most likely YES, so a tournament card shows its front-runners. */
const leading = (markets: GlobalMarket[]) =>
  [...markets].filter((m) => m.status === 'open').sort((a, b) => (b.yesBuy ?? 0) - (a.yesBuy ?? 0))

export function EventCard({ event, onPress }: { event: GlobalEvent; onPress?: () => void }) {
  const open = leading(event.markets)
  const single = event.markets.length === 1
  const meta = [
    event.isLive ? 'Live' : null,
    event.volumeUsd !== null ? `${formatCompactUsd(event.volumeUsd)} vol` : null,
    closesIn(event.closeTime),
  ].filter(Boolean)

  return (
    <AppPressable
      accessibilityLabel={event.title}
      disabled={!onPress}
      onPress={onPress}
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 18,
        borderWidth: 1,
        gap: 12,
        padding: 15,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <TokenAvatar imageUrl={event.imageUrl} size={38} symbol={event.title} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={2} style={[text.bodyStrong, { color: colors.text, fontSize: 14.5, lineHeight: 20 }]}>
            {event.title}
          </Text>
          <Text numberOfLines={1} style={[text.micro, { color: event.isLive ? colors.up : colors.textMuted }]}>
            {meta.join(' · ')}
          </Text>
        </View>
      </View>

      {single && event.markets[0] ? (
        <ProbabilityBar market={event.markets[0]} />
      ) : (
        <View style={{ gap: 7 }}>
          {open.slice(0, 3).map((m) => (
            <View key={m.id} style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <Text numberOfLines={1} style={[text.caption, { color: colors.text, flex: 1 }]}>
                {m.title}
              </Text>
              <Text style={[text.label, tabular, { color: colors.text }]}>
                {yesShare(m) === null ? '—' : `${Math.round((yesShare(m) as number) * 100)}%`}
              </Text>
            </View>
          ))}
          {open.length > 3 ? (
            <Text style={[text.micro, { color: colors.textFaint }]}>{`+${open.length - 3} more`}</Text>
          ) : null}
        </View>
      )}
    </AppPressable>
  )
}
