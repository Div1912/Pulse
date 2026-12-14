import { useStore } from '@nanostores/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'expo-router'
import { Alert, ScrollView, Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { resetPractice } from '@/features/practice/practice-api'
import { usePracticeBook } from '@/features/practice/use-practice'
import { ApiError } from '@/shared/api/client'
import type { PracticePosition } from '@/shared/api/types'
import { formatChange, formatTokenAmount, formatUsd } from '@/shared/format'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { SecondaryButton, TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { PulseLoader } from '@/shared/ui/pulse-loader'

const signed = (n: number) => `${n >= 0 ? '+' : '−'}${formatUsd(n)}`

/** Portfolio tab while Practice mode is on: practice cash, positions valued at CoinGecko prices, recent fills. */
export function PracticePortfolio() {
  const router = useRouter()
  const session = useStore($session)
  const book = usePracticeBook()
  const queryClient = useQueryClient()
  const reset = useMutation({
    mutationFn: () => resetPractice(session?.token as string),
    onSuccess: (data) => queryClient.setQueryData(['practice', session?.user.wallet], data),
  })

  function confirmReset() {
    Alert.alert('Reset practice?', 'Your practice book goes back to $1,000 cash with nothing held.', [
      { style: 'cancel', text: 'Cancel' },
      { onPress: () => reset.mutate(), style: 'destructive', text: 'Reset' },
    ])
  }

  if (book.isPending) {
    return (
      <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
        <PulseLoader color={colors.accent} />
      </View>
    )
  }
  if (book.isError || !book.data) {
    return (
      <View style={{ alignItems: 'center', flex: 1, gap: 8, justifyContent: 'center' }}>
        <Text style={[text.bodyStrong, { color: colors.text }]}>Couldn’t load your practice book</Text>
        <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
          {book.error instanceof ApiError ? book.error.message : 'Please try again.'}
        </Text>
        <TextButton label="Try again" onPress={() => void book.refetch()} />
      </View>
    )
  }

  const data = book.data
  const pnl = data.pnlUsd
  return (
    <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
      <View style={{ gap: 4 }}>
        <Text style={[text.caption, { color: colors.textMuted }]}>Practice value</Text>
        <Text style={[text.titleXl, tabular, { color: colors.text }]}>
          {data.totalUsd === null ? '—' : formatUsd(data.totalUsd)}
        </Text>
        <Text
          style={[text.body, tabular, { color: pnl === null ? colors.textMuted : pnl >= 0 ? colors.up : colors.down }]}
        >
          {pnl === null
            ? 'A held token has no price right now'
            : `${signed(pnl)} since start (${formatUsd(data.startUsd)})`}
        </Text>
        <Text style={[text.caption, tabular, { color: colors.textFaint }]}>Cash {formatUsd(data.cashUsd)}</Text>
      </View>

      {data.positions.length === 0 ? (
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 6, padding: 16 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Nothing held yet</Text>
          <Text style={[text.body, { color: colors.textMuted }]}>
            Open any token from Discover and buy. The fill uses Jupiter’s real price with practice money.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          {data.positions.map((p) => (
            <PositionCard
              key={p.mint}
              onOpen={() => router.push(ROUTES.token(p.mint))}
              onSell={() => router.push(ROUTES.sell(p.mint, p.symbol, 100))}
              position={p}
            />
          ))}
        </View>
      )}

      {data.trades.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={[text.caption, { color: colors.textMuted }]}>Recent practice trades</Text>
          {data.trades.slice(0, 10).map((t) => (
            <View key={`${t.at}-${t.mint}-${t.side}`} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.body, { color: colors.text }]}>
                {t.side === 'buy' ? 'Bought' : 'Sold'} {t.symbol}
              </Text>
              <Text style={[text.body, tabular, { color: colors.textMuted }]}>{formatUsd(t.usd)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <TextButton label={reset.isPending ? 'Resetting…' : 'Reset practice'} onPress={confirmReset} />
      <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
        Practice money only. Prices by CoinGecko, fills at Jupiter’s real quote.
      </Text>
    </ScrollView>
  )
}

function PositionCard({
  onOpen,
  onSell,
  position: p,
}: {
  onOpen: () => void
  onSell: () => void
  position: PracticePosition
}) {
  const up = (p.pnlUsd ?? 0) >= 0
  return (
    <AppPressable
      accessibilityLabel={`Open ${p.symbol}`}
      onPress={onOpen}
      style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 10, padding: 14 }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>{p.symbol}</Text>
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            {formatTokenAmount(p.tokens.toFixed(9))} · cost {formatUsd(p.costUsd)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
            {p.valueUsd === null ? '—' : formatUsd(p.valueUsd)}
          </Text>
          <Text
            style={[
              text.caption,
              tabular,
              { color: p.pnlUsd === null ? colors.textMuted : up ? colors.up : colors.down },
            ]}
          >
            {p.pnlUsd === null ? 'No price' : `${signed(p.pnlUsd)} · ${formatChange(p.pnlPct)}`}
          </Text>
        </View>
      </View>
      <SecondaryButton label="Sell" onPress={onSell} />
    </AppPressable>
  )
}
