import { Text, TextInput, View } from 'react-native'

import { formatPerpPrice } from '@/features/perps/perp-format'
import type { PerpRiskPlan, PerpRiskPreview } from '@/shared/api/types'
import { colors, fonts, tabular, text } from '@/shared/tokens'
import { SecondaryButton } from '@/shared/ui/button'
import { useMoney } from '@/shared/use-money'

const fieldStyle = [
  text.bodyStrong,
  tabular,
  {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderRadius: 10,
    borderWidth: 1,
    color: colors.text,
    height: 42,
    paddingHorizontal: 12,
  },
] as const

function Field({
  label,
  onChange,
  placeholder,
  value,
}: {
  label: string
  onChange: (v: string) => void
  placeholder?: string
  value: string
}) {
  return (
    <View style={{ flex: 1, gap: 5 }}>
      <Text style={[text.micro, { color: colors.textMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        keyboardType="decimal-pad"
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        style={fieldStyle}
        value={value}
      />
    </View>
  )
}

function Row({ label, tone, value }: { label: string; tone?: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 26 }}>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.caption, tabular, { color: tone ?? colors.text, fontFamily: fonts.medium }]}>{value}</Text>
    </View>
  )
}

const signed = (n: number, fmt: (v: number) => string) => `${n < 0 ? '−' : '+'}${fmt(Math.abs(n))}`

export function RiskPlanRows({ plan }: { plan: PerpRiskPlan }) {
  const money = useMoney()
  return (
    <>
      <Row label="Loss at stop (est.)" tone={colors.dangerFg} value={`−${money(plan.lossAtStopUsd)}`} />
      {plan.profitAtTargetUsd !== null ? (
        <Row label="Profit at target (est.)" tone={colors.safeFg} value={signed(plan.profitAtTargetUsd, money)} />
      ) : null}
      {plan.grossRR !== null && plan.netRR !== null ? (
        <Row label="Net R:R" value={`${plan.netRR.toFixed(2)}x (${plan.grossRR.toFixed(2)}x gross)`} />
      ) : null}
      <Row label="Position size" value={money(plan.notionalUsd)} />
      <Row label="Margin" value={money(plan.marginUsd)} />
      <Row label="Leverage" value={`${plan.leverage.toFixed(1)}x`} />
      <Row label="Stop / Target" value={`${formatPerpPrice(plan.stopLoss)} / ${formatPerpPrice(plan.takeProfit)}`} />
      <Row label="Liquidation (est.)" tone={colors.dangerFg} value={formatPerpPrice(plan.liquidationPrice)} />
    </>
  )
}

export const RISK_DISCLAIMER = 'Estimates include Phoenix fees; funding, slippage and gaps are not guaranteed.'

/** Compact exchange-grade Risk-first order ticket. */
export function RiskFirstForm({
  loading,
  maxMargin,
  onMaxMargin,
  onPlannedLoss,
  onStopText,
  onTargetText,
  onUseLoss,
  plannedLoss,
  preview,
  stopRequired,
  stopText,
  targetText,
}: {
  loading: boolean
  maxMargin: string
  onMaxMargin: (v: string) => void
  onPlannedLoss: (v: string) => void
  onStopText: (v: string) => void
  onTargetText: (v: string) => void
  onUseLoss: (usd: number) => void
  plannedLoss: string
  preview: PerpRiskPreview | undefined
  stopRequired: boolean
  stopText: string
  targetText: string
}) {
  const money = useMoney()
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Field label="Risk ($)" onChange={onPlannedLoss} placeholder="5" value={plannedLoss} />
        <Field label={stopRequired ? 'SL % *' : 'SL %'} onChange={onStopText} placeholder="5" value={stopText} />
        <Field label="TP %" onChange={onTargetText} placeholder="Off" value={targetText} />
      </View>

      <Field label="Max margin (optional, USDC)" onChange={onMaxMargin} placeholder="Auto" value={maxMargin} />

      <View
        style={{
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
          borderRadius: 12,
          borderWidth: 1,
          gap: 8,
          opacity: loading ? 0.65 : 1,
          padding: 12,
        }}
      >
        {!preview ? (
          <Text style={[text.caption, { color: colors.textMuted }]}>
            {loading ? 'Sizing position…' : 'Enter risk and stop distance to size.'}
          </Text>
        ) : preview.ok ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ gap: 1 }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Size</Text>
                <Text style={[text.label, tabular, { color: colors.text }]}>{money(preview.plan.notionalUsd)}</Text>
              </View>
              <View style={{ gap: 1 }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Margin</Text>
                <Text style={[text.label, tabular, { color: colors.text }]}>{money(preview.plan.marginUsd)}</Text>
              </View>
              <View style={{ gap: 1 }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Leverage</Text>
                <Text
                  style={[text.label, tabular, { color: colors.text }]}
                >{`${preview.plan.leverage.toFixed(1)}x`}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 1 }}>
                <Text style={[text.micro, { color: colors.textFaint }]}>Est. Liq</Text>
                <Text style={[text.label, tabular, { color: colors.dangerFg }]}>
                  {formatPerpPrice(preview.plan.liquidationPrice)}
                </Text>
              </View>
            </View>
            <View
              style={{
                borderTopColor: colors.hairline,
                borderTopWidth: 1,
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: 8,
              }}
            >
              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
                {`SL ${formatPerpPrice(preview.plan.stopLoss)} (−${money(preview.plan.lossAtStopUsd)})`}
              </Text>
              <Text style={[text.micro, tabular, { color: colors.safeFg }]}>
                {preview.plan.takeProfit !== null && preview.plan.profitAtTargetUsd !== null
                  ? `TP ${formatPerpPrice(preview.plan.takeProfit)} (+${money(preview.plan.profitAtTargetUsd)})`
                  : 'No TP'}
              </Text>
            </View>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={[text.caption, { color: colors.riskyFg }]}>{preview.message}</Text>
            {preview.maxPlannedLossUsd !== null ? (
              <SecondaryButton
                label={`Use ${money(preview.maxPlannedLossUsd)} risk`}
                onPress={() => onUseLoss(preview.maxPlannedLossUsd as number)}
              />
            ) : null}
          </View>
        )}
      </View>
    </View>
  )
}
