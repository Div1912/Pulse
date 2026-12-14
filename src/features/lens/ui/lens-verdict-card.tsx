import { Text, View } from 'react-native'

import { LensRangeBar } from '@/features/lens/ui/lens-range-bar'
import { formatPerpPrice } from '@/features/perps/perp-format'
import type { LensEvaluateResponse, SafetyLabel as ApiSafetyLabel } from '@/shared/api/types'
import { formatUsd } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { GroupCard } from '@/shared/ui/group-card'
import { SafetyPill, type SafetyLabel as UiSafetyLabel } from '@/shared/ui/safety-pill'

const toUiSafety = (s: ApiSafetyLabel): UiSafetyLabel =>
  s === 'safe' ? 'Safe' : s === 'risky' ? 'Risky' : s === 'danger' ? 'Danger' : 'Unknown'

function formatRR(rr: number | null): string {
  if (rr === null || !Number.isFinite(rr)) return '—'
  return `${rr.toFixed(2)}x`
}

export function LensVerdictCard({ ev }: { ev: LensEvaluateResponse }) {
  const { asset, draft, lifecycle, marketSizing, math, onChain } = ev

  const statusTone: 'green' | 'amber' | 'red' =
    lifecycle.status === 'valid_entry'
      ? 'green'
      : lifecycle.status === 'late_drifted' || lifecycle.status === 'waiting_for_entry'
        ? 'amber'
        : 'red'

  const badgeBg = statusTone === 'green' ? colors.safeBg : statusTone === 'amber' ? colors.riskyBg : colors.dangerBg
  const badgeFg = statusTone === 'green' ? colors.safeFg : statusTone === 'amber' ? colors.riskyFg : colors.dangerFg

  const rrColor =
    math.currentRR === null
      ? colors.dangerFg
      : math.currentRR >= 1.5
        ? colors.safeFg
        : math.currentRR >= 0.8
          ? colors.riskyFg
          : colors.dangerFg

  const entryLabel =
    draft.entry === null
      ? 'Market (CMP)'
      : Array.isArray(draft.entry)
        ? `${formatPerpPrice(draft.entry[0])} – ${formatPerpPrice(draft.entry[1])}`
        : formatPerpPrice(draft.entry)

  const driftCaption =
    math.driftPct === null
      ? null
      : `${math.driftPct >= 0 ? '+' : ''}${math.driftPct.toFixed(1)}% ${math.driftPct >= 0 ? 'toward TP' : 'from entry'}`

  return (
    <GroupCard style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View
          style={{
            backgroundColor: badgeBg,
            borderRadius: radius.pill,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text style={[text.label, { color: badgeFg }]}>{lifecycle.headline}</Text>
        </View>
        {draft.sourceTag ? (
          <Text style={[text.micro, { color: colors.textFaint }]}>{`Source ${draft.sourceTag}`}</Text>
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View
          style={{
            backgroundColor: colors.surface2,
            borderRadius: radius.chip,
            flex: 1,
            gap: 4,
            padding: 12,
          }}
        >
          <Text style={[text.micro, { color: colors.textMuted }]}>Original entry</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 18 }]}>{entryLabel}</Text>
          <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
            {`Original R:R ${formatRR(math.originalRR)}`}
          </Text>
        </View>

        <View
          style={{
            backgroundColor: colors.surface2,
            borderRadius: radius.chip,
            flex: 1,
            gap: 4,
            padding: 12,
          }}
        >
          <Text style={[text.micro, { color: colors.textMuted }]}>Current market price</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 18 }]}>
            {formatPerpPrice(asset.priceUsd)}
          </Text>
          <Text style={[text.micro, tabular, { color: rrColor }]}>
            {`Current R:R ${formatRR(math.currentRR)}${driftCaption ? ` · ${driftCaption}` : ''}`}
          </Text>
        </View>
      </View>

      <LensRangeBar
        entryUsd={math.entryRef}
        nowTone={statusTone}
        nowUsd={asset.priceUsd}
        stopLossUsd={draft.stopLoss}
        targetUsd={math.activeTarget}
      />

      <Text style={[text.body, { color: colors.textMuted }]}>{lifecycle.reason}</Text>

      {marketSizing.leverageWarning ? (
        <View
          style={{
            backgroundColor: colors.riskyBg,
            borderRadius: radius.chip,
            paddingHorizontal: 12,
            paddingVertical: 9,
          }}
        >
          <Text style={[text.caption, { color: colors.riskyFg }]}>{marketSizing.leverageWarning}</Text>
        </View>
      ) : null}

      {onChain.safetyLabel || onChain.liquidityUsd !== null || onChain.smartMoneyNote ? (
        <View
          style={{
            borderTopColor: colors.hairline,
            borderTopWidth: 1,
            gap: 8,
            paddingTop: 12,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {onChain.safetyLabel ? <SafetyPill compact label={toUiSafety(onChain.safetyLabel)} /> : null}
            {onChain.liquidityUsd !== null ? (
              <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                {`Pool liquidity ${formatUsd(onChain.liquidityUsd)}`}
              </Text>
            ) : null}
            {onChain.estimatedExitSlippagePct !== null && onChain.estimatedExitSlippagePct >= 1.5 ? (
              <Text style={[text.caption, tabular, { color: colors.riskyFg }]}>
                {`~${onChain.estimatedExitSlippagePct.toFixed(1)}% SL slippage`}
              </Text>
            ) : null}
          </View>
          {onChain.safetyReason ? (
            <Text style={[text.micro, { color: colors.textFaint }]}>{onChain.safetyReason}</Text>
          ) : null}
          {onChain.smartMoneyNote ? (
            <Text style={[text.caption, { color: colors.safeFg }]}>{onChain.smartMoneyNote}</Text>
          ) : null}
        </View>
      ) : null}
    </GroupCard>
  )
}
