import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import type { PredictBuy } from '@/features/predict/data-access/practice-predict-api'
import { cents } from '@/features/predict/ui/predict-ui-global'
import { ApiError } from '@/shared/api/client'
import type { GlobalMarket, PracticePredictionView } from '@/shared/api/types'
import { formatUsd } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { GlassModal } from '@/shared/ui/glass-modal'

const MIN = 5
const AMOUNTS: readonly Choice<number>[] = [5, 10, 25, 50].map((n) => ({ id: String(n), label: `$${n}`, value: n }))

/** Buy YES / NO sheet (mount it with a key per market and side so it starts fresh) (practice money): amount → contracts, payout if right, profit. The server fills at its live price. */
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
      setError(e instanceof ApiError ? e.message : 'Could not place the practice order. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassModal onClose={onClose} visible={side !== null}>
      <View style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <Text style={[text.caption, { color: colors.accent }]}>PRACTICE · no real money</Text>
          <Text style={[text.title, { color: colors.text }]}>
            {`Buy ${side === 'yes' ? 'YES' : 'NO'} · ${cents(price)}`}
          </Text>
          <Text numberOfLines={2} style={[text.body, { color: colors.textMuted }]}>
            {market.title}
          </Text>
        </View>
        <ChoiceChips
          choices={AMOUNTS}
          onChange={(v) => {
            setCustom('')
            setPreset(v)
          }}
          value={typed === null ? preset : -1}
        />
        <TextInput
          accessibilityLabel="Custom amount in dollars"
          keyboardType="decimal-pad"
          onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
          placeholder={`Or type an amount ($${MIN} or more)`}
          placeholderTextColor={colors.textFaint}
          style={[
            text.body,
            {
              backgroundColor: colors.surface2,
              borderRadius: radius.button,
              color: colors.text,
              height: 48,
              paddingHorizontal: 14,
            },
          ]}
          value={custom}
        />
        <View style={{ backgroundColor: colors.surface2, borderRadius: radius.card, gap: 6, padding: 14 }}>
          <Row label="Contracts" value={contracts === null ? '—' : contracts.toFixed(2)} />
          <Row label="Pays if right" value={contracts === null ? '—' : formatUsd(contracts)} />
          <Row
            color={colors.up}
            label="Profit if right"
            value={
              profit === null || amount <= 0 ? '—' : `+${formatUsd(profit)} (${Math.round((profit / amount) * 100)}%)`
            }
          />
          {cashUsd !== null ? <Row label="Practice cash" value={formatUsd(cashUsd)} /> : null}
        </View>
        {error ? <Text style={[text.body, { color: colors.dangerFg }]}>{error}</Text> : null}
        <PrimaryButton
          disabled={!amountOk || price === null}
          label={`Buy ${side === 'yes' ? 'YES' : 'NO'} for ${formatUsd(Number.isFinite(amount) ? amount : 0)}`}
          loading={busy}
          onPress={() => void buy()}
        />
        <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
          Fills at the live price when you tap. Fees on the real market are not included in practice.
        </Text>
      </View>
    </GlassModal>
  )
}

function Row({ color, label, value }: { color?: string; label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.label, tabular, { color: color ?? colors.text }]}>{value}</Text>
    </View>
  )
}

/** One practice position with its live value and a Cash out button. */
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
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.card, gap: 10, padding: 14 }}>
      <View style={{ gap: 2 }}>
        <Text
          numberOfLines={1}
          onPress={onPress}
          style={[text.bodyStrong, { color: colors.text }]}
        >{`${position.side === 'yes' ? 'YES' : 'NO'} · ${position.marketTitle}`}</Text>
        <Text numberOfLines={1} style={[text.caption, { color: colors.textMuted }]}>
          {position.eventTitle}
        </Text>
      </View>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Text style={[text.label, tabular, { color: colors.text }]}>
            {position.valueUsd === null ? '—' : formatUsd(position.valueUsd)}
            {pnl === null ? '' : `  ${pnl >= 0 ? '+' : '−'}${formatUsd(Math.abs(pnl))}`}
          </Text>
          <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
            {`Paid ${formatUsd(position.costUsd)} · pays ${formatUsd(position.maxPayoutUsd)} if right`}
          </Text>
        </View>
        {onCashOut && canSell ? (
          <SecondaryButton
            disabled={busy}
            label="Cash out"
            onPress={onCashOut}
            style={{ height: 40, paddingHorizontal: 14 }}
          />
        ) : position.status !== 'open' ? (
          <Text style={[text.caption, { color: colors.textMuted }]}>Waiting for result</Text>
        ) : null}
      </View>
    </View>
  )
}
