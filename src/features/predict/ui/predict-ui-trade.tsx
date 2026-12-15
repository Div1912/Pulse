import { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'

import type { PredictBuy } from '@/features/predict/data-access/practice-predict-api'
import { cents } from '@/features/predict/ui/predict-ui-global'
import { ApiError } from '@/shared/api/client'
import type { GlobalMarket, PracticePredictionView } from '@/shared/api/types'
import { formatUsd } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'

const MIN = 5
const AMOUNTS = [5, 10, 25, 50] as const

/** Buy YES / NO sheet (practice balance). */
export function TradeSheet({
  cashUsd,
  eventId,
  market,
  onBuy,
  onClose,
  side,
}: {
  cashUsd: number | null
  eventId: string
  market: GlobalMarket
  onBuy: (input: PredictBuy) => Promise<unknown>
  onClose: () => void
  side: 'yes' | 'no' | null
}) {
  const [preset, setPreset] = useState(10)
  const [custom, setCustom] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const price = side === 'yes' ? market.yesBuy : side === 'no' ? market.noBuy : null
  const typed = custom.trim() === '' ? null : Number(custom)
  const amount = typed ?? preset
  const amountOk = Number.isFinite(amount) && amount >= MIN && (cashUsd === null || amount <= cashUsd)
  const contracts = price && price > 0 ? amount / price : null
  const profit = contracts === null ? null : contracts - amount

  async function buy() {
    if (!side) return
    setBusy(true)
    setError(null)
    try {
      await onBuy({ amountUsd: amount, eventId, marketId: market.id, side })
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not place order. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassModal
      onClose={onClose}
      showClose
      subtitle={market.title}
      title={`Buy ${side === 'yes' ? 'YES' : 'NO'} · ${cents(price)}`}
      visible={side !== null}
    >
      <ScrollView
        contentContainerStyle={{ gap: 14 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 1 }}
      >
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {AMOUNTS.map((n) => {
            const active = typed === null && preset === n
            return (
              <AppPressable
                key={n}
                accessibilityLabel={`$${n}`}
                onPress={() => {
                  setCustom('')
                  setPreset(n)
                }}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.03)',
                  borderColor: active ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)',
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingVertical: 10,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={[text.bodyStrong, tabular, { color: active ? colors.text : colors.textMuted, fontSize: 13.5 }]}
                >
                  {`$${n}`}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        <TextInput
          accessibilityLabel="Custom amount in dollars"
          keyboardType="decimal-pad"
          onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
          placeholder={`Custom amount ($${MIN}+)`}
          placeholderTextColor={colors.textFaint}
          style={[
            text.body,
            tabular,
            {
              backgroundColor: 'rgba(255,255,255,0.035)',
              borderColor: 'rgba(255,255,255,0.1)',
              borderRadius: 14,
              borderWidth: 1,
              color: colors.text,
              height: 46,
              paddingHorizontal: 14,
            },
          ]}
          value={custom}
        />

        <View
          style={{
            backgroundColor: 'rgba(255,255,255,0.035)',
            borderColor: 'rgba(255,255,255,0.08)',
            borderRadius: 16,
            borderWidth: 1,
            gap: 8,
            padding: 14,
          }}
        >
          <Row label="Contracts" value={contracts === null ? '—' : contracts.toFixed(2)} />
          <Row label="Payout if right" value={contracts === null ? '—' : formatUsd(contracts)} />
          <Row
            color={colors.up}
            label="Profit if right"
            value={
              profit === null || amount <= 0 ? '—' : `+${formatUsd(profit)} (${Math.round((profit / amount) * 100)}%)`
            }
          />
          {cashUsd !== null ? <Row label="Practice balance" value={formatUsd(cashUsd)} /> : null}
        </View>

        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}

        <PrimaryButton
          disabled={!amountOk || price === null}
          label={`Buy ${side === 'yes' ? 'YES' : 'NO'} · ${formatUsd(Number.isFinite(amount) ? amount : 0)}`}
          loading={busy}
          onPress={() => void buy()}
        />
      </ScrollView>
    </GlassModal>
  )
}

function Row({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.bodyStrong, tabular, { color: color ?? colors.text, fontSize: 13.5 }]}>{value}</Text>
    </View>
  )
}

/** One practice position with live value and Cash out action. */
export function PositionRow({
  busy,
  onCashOut,
  onPress,
  position,
}: {
  busy?: boolean
  onCashOut?: () => void
  onPress?: () => void
  position: PracticePredictionView
}) {
  const pnl = position.pnlUsd
  const canSell = position.status === 'open' && position.markPrice !== null
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 16,
        borderWidth: 1,
        gap: 10,
        padding: 14,
      }}
    >
      <View style={{ gap: 2 }}>
        <Text numberOfLines={1} onPress={onPress} style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
          <Text style={{ color: position.side === 'yes' ? colors.up : colors.down }}>
            {position.side === 'yes' ? 'YES' : 'NO'}
          </Text>
          {` · ${position.marketTitle}`}
        </Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {position.eventTitle}
        </Text>
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Text style={[text.bodyStrong, tabular, { color: colors.text, fontSize: 14 }]}>
            {position.valueUsd === null ? '—' : formatUsd(position.valueUsd)}
            {pnl === null ? null : (
              <Text style={{ color: pnl >= 0 ? colors.up : colors.down }}>
                {`  ${pnl >= 0 ? '+' : '−'}${formatUsd(Math.abs(pnl))}`}
              </Text>
            )}
          </Text>
          <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
            {`Cost ${formatUsd(position.costUsd)} · max ${formatUsd(position.maxPayoutUsd)}`}
          </Text>
        </View>
        {onCashOut && canSell ? (
          <SecondaryButton
            disabled={busy}
            label="Cash out"
            onPress={onCashOut}
            style={{ borderRadius: radius.pill, height: 36, paddingHorizontal: 14 }}
          />
        ) : position.status !== 'open' ? (
          <Text style={[text.micro, { color: colors.textMuted }]}>Settling</Text>
        ) : null}
      </View>
    </View>
  )
}
