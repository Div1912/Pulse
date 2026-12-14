import type { ReactNode } from 'react'
import { Text, View } from 'react-native'

import { LensRangeBar } from '@/features/lens/ui/lens-range-bar'
import { formatPerpPrice } from '@/features/perps/perp-format'
import type { LensEvaluateResponse, SafetyLabel as ApiSafetyLabel } from '@/shared/api/types'
import { formatCompactUsd } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { GroupCard } from '@/shared/ui/group-card'
import { SafetyPill, type SafetyLabel as UiSafetyLabel } from '@/shared/ui/safety-pill'

const toUiSafety = (s: ApiSafetyLabel): UiSafetyLabel =>
  s === 'safe' ? 'Safe' : s === 'risky' ? 'Risky' : s === 'danger' ? 'Danger' : 'Unknown'

const rr = (v: number | null) => (v === null || !Number.isFinite(v) ? null : `${v.toFixed(2)}x`)

/** The verdict: one status, entry vs now, R:R then and now, the range bar, and a one-line safety note. */
export function LensVerdictCard({ ev, header }: { ev: LensEvaluateResponse; header?: ReactNode }) {
  const { asset, draft, lifecycle, marketSizing, math, onChain } = ev

  const tone: 'green' | 'amber' | 'red' =
    lifecycle.status === 'valid_entry'
      ? 'green'
      : lifecycle.status === 'late_drifted' || lifecycle.status === 'waiting_for_entry'
        ? 'amber'
        : 'red'
  const badgeBg = tone === 'green' ? colors.safeBg : tone === 'amber' ? colors.riskyBg : colors.dangerBg
  const badgeFg = tone === 'green' ? colors.safeFg : tone === 'amber' ? colors.riskyFg : colors.dangerFg

  const entryLabel =
    draft.entry === null
      ? 'Market'
      : Array.isArray(draft.entry)
        ? `${formatPerpPrice(draft.entry[0])} – ${formatPerpPrice(draft.entry[1])}`
        : formatPerpPrice(draft.entry)

  const drift = math.driftPct === null ? null : `${math.driftPct >= 0 ? '+' : ''}${math.driftPct.toFixed(1)}% vs entry`
  const original = rr(math.originalRR)
  const current = rr(math.currentRR)
  const dead = lifecycle.status === 'already_played_out' || lifecycle.status === 'incomplete'
  const rrLine =
    original && current && !dead ? `Gross R:R ${original} → ${current}` : original ? `Gross R:R ${original}` : null
  const currentColor =
    math.currentRR === null
      ? colors.textMuted
      : math.currentRR >= 1.5
        ? colors.safeFg
        : math.currentRR >= 0.8
          ? colors.riskyFg
          : colors.dangerFg

  const showSafety = onChain.safetyLabel !== null || onChain.liquidityUsd !== null
  const highSlippage = onChain.estimatedExitSlippagePct !== null && onChain.estimatedExitSlippagePct >= 1.5

  return (
    <GroupCard style={{ gap: 14 }}>
      {header}

      <View style={{ gap: 6 }}>
        <View
          style={{
            alignSelf: 'flex-start',
            backgroundColor: badgeBg,
            borderRadius: radius.pill,
            paddingHorizontal: 10,
            paddingVertical: 4,
          }}
        >
          <Text style={[text.label, { color: badgeFg }]}>{lifecycle.headline}</Text>
        </View>
        <Text style={[text.caption, { color: colors.textMuted }]}>{lifecycle.reason}</Text>
      </View>

      <View style={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Entry</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 20 }]}>{entryLabel}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', flex: 1, gap: 2 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Now</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 20 }]}>
            {formatPerpPrice(asset.priceUsd)}
          </Text>
        </View>
      </View>

      <LensRangeBar
        entryUsd={math.entryRef}
        nowTone={tone}
        nowUsd={asset.priceUsd}
        stopLossUsd={draft.stopLoss}
        targetUsd={math.activeTarget}
      />

      {rrLine || drift ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={[text.caption, tabular, { color: dead ? colors.textMuted : currentColor }]}>{rrLine ?? ''}</Text>
          {drift ? <Text style={[text.caption, tabular, { color: colors.textMuted }]}>{drift}</Text> : null}
        </View>
      ) : null}

      {marketSizing.leverageWarning && !dead ? (
        <View style={{ backgroundColor: colors.riskyBg, borderRadius: radius.chip, padding: 10 }}>
          <Text style={[text.caption, { color: colors.riskyFg }]}>{marketSizing.leverageWarning}</Text>
        </View>
      ) : null}

      {showSafety || onChain.smartMoneyNote ? (
        <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 12 }}>
          {showSafety ? (
            <View style={{ alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {onChain.safetyLabel ? <SafetyPill compact label={toUiSafety(onChain.safetyLabel)} /> : null}
              {onChain.liquidityUsd !== null ? (
                <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                  {`Liquidity ${formatCompactUsd(onChain.liquidityUsd)}`}
                </Text>
              ) : null}
              {highSlippage ? (
                <Text style={[text.caption, tabular, { color: colors.riskyFg }]}>
                  {`Est. exit cost ~${onChain.estimatedExitSlippagePct!.toFixed(1)}%`}
                </Text>
              ) : null}
            </View>
          ) : null}
          {onChain.safetyLabel === 'danger' && onChain.safetyReason ? (
            <Text style={[text.micro, { color: colors.dangerFg }]}>{onChain.safetyReason}</Text>
          ) : null}
          {onChain.smartMoneyNote ? (
            <Text style={[text.caption, { color: colors.safeFg }]}>{onChain.smartMoneyNote}</Text>
          ) : null}
        </View>
      ) : null}
    </GroupCard>
  )
}
