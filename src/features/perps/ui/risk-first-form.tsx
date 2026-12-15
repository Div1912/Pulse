import { Text, TextInput, View } from 'react-native'

import { formatPerpPrice } from '@/features/perps/perp-format'
import type { PerpRiskPlan, PerpRiskPreview } from '@/shared/api/types'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { SecondaryButton } from '@/shared/ui/button'
import { GroupCard } from '@/shared/ui/group-card'
import { useMoney } from '@/shared/use-money'

const fieldStyle = [
  text.title,
  tabular,
  {
    backgroundColor: colors.surface2,
    borderRadius: radius.button,
    color: colors.text,
    height: 52,
    paddingHorizontal: 14,
  },
] as const

function Field({
  label,
  onChange,
  placeholder,
  suffix,
  value,
}: {
  label: string
  onChange: (v: string) => void
  placeholder?: string
  suffix?: string
  value: string
}) {
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Text style={[text.label, { color: colors.textMuted }]}>{suffix ? `${label} (${suffix})` : label}</Text>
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
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', minHeight: 28 }}>
      <Text style={[text.body, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.body, tabular, { color: tone ?? colors.text }]}>{value}</Text>
    </View>
  )
}

const signed = (n: number, fmt: (v: number) => string) => `${n < 0 ? '−' : '+'}${fmt(Math.abs(n))}`

/**
 * The numbers of a Risk-first plan, as estimates: the loss is what the stop would cost if it fills at its price, fees
 * included, and says so. Used by the order form and again on the review screen.
 */
export function RiskPlanRows({ plan }: { plan: PerpRiskPlan }) {
  const money = useMoney()
  return (
    <>
      <Row label="Planned loss at stop (est.)" tone={colors.dangerFg} value={`−${money(plan.lossAtStopUsd)}`} />
      {plan.profitAtTargetUsd !== null ? (
        <Row
          label="Profit at target (est., after fees)"
          tone={colors.safeFg}
          value={signed(plan.profitAtTargetUsd, money)}
        />
      ) : null}
      {plan.grossRR !== null && plan.netRR !== null ? (
        <Row label="Reward/risk" value={`${plan.grossRR.toFixed(2)}x gross · ${plan.netRR.toFixed(2)}x net`} />
      ) : null}
      <Row label="Position size" value={money(plan.notionalUsd)} />
      <Row label="Margin" value={money(plan.marginUsd)} />
      <Row label="Leverage" value={`${plan.leverage.toFixed(1)}x (up to ${plan.leverageCap}x)`} />
      <Row label="Stop-loss" value={formatPerpPrice(plan.stopLoss)} />
      {plan.takeProfit !== null ? <Row label="Take-profit" value={formatPerpPrice(plan.takeProfit)} /> : null}
      <Row label="Fees (est.)" value={`${money(plan.entryFeeUsd)} entry · ${money(plan.exitFeeUsd)} exit at stop`} />
      <Row
        label="Liquidation (est.)"
        tone={colors.dangerFg}
        value={`${formatPerpPrice(plan.liquidationPrice)} · ${plan.stopToLiquidationPct.toFixed(1)}% past stop`}
      />
    </>
  )
}

export const RISK_DISCLAIMER =
  'Planned loss is an estimate at your stop price, with Phoenix fees included. Funding, slippage and price gaps are not, so a real stop-loss fill can be worse. A stop-loss cannot guarantee a maximum loss.'

/** Risk-first entry: plan the loss, set the stop and target, and see the position Pulse sizes for it. */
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
    <>
      <GroupCard style={{ gap: 12 }}>
        <Field label="Planned loss at stop" onChange={onPlannedLoss} suffix="USDC" value={plannedLoss} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Field
            label={stopRequired ? 'Stop loss · required' : 'Stop loss'}
            onChange={onStopText}
            suffix="%"
            value={stopText}
          />
          <Field label="Take profit" onChange={onTargetText} placeholder="Off" suffix="%" value={targetText} />
        </View>
        <Field
          label="Margin limit · optional"
          onChange={onMaxMargin}
          placeholder="All free collateral"
          suffix="USDC"
          value={maxMargin}
        />
      </GroupCard>

      <GroupCard style={{ gap: 2, opacity: loading ? 0.7 : 1 }}>
        <Text style={[text.label, { color: colors.textMuted, marginBottom: 6 }]}>Estimated position</Text>
        {!preview ? (
          <Text style={[text.body, { color: colors.textMuted }]}>
            {loading ? 'Calculating…' : 'Enter a planned loss and a stop loss distance.'}
          </Text>
        ) : preview.ok ? (
          <RiskPlanRows plan={preview.plan} />
        ) : (
          <View style={{ gap: 10 }}>
            <View style={{ backgroundColor: colors.riskyBg, borderRadius: radius.chip, padding: 12 }}>
              <Text style={[text.caption, { color: colors.riskyFg }]}>{preview.message}</Text>
            </View>
            {preview.maxPlannedLossUsd !== null ? (
              <SecondaryButton
                label={`Use ${money(preview.maxPlannedLossUsd)} planned loss`}
                onPress={() => onUseLoss(preview.maxPlannedLossUsd as number)}
              />
            ) : null}
          </View>
        )}
      </GroupCard>
      <Text style={[text.caption, { color: colors.textMuted }]}>{RISK_DISCLAIMER}</Text>
    </>
  )
}
