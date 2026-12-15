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

/** Clean, compact setup verdict: status, entry vs live price, range bar, R:R, and on-chain safety. */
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
        ? `${formatPerpPrice(draft.entry[0])}–${formatPerpPrice(draft.entry[1])}`
        : formatPerpPrice(draft.entry)

  const drift = math.driftPct === null ? null : `${math.driftPct >= 0 ? '+' : ''}${math.driftPct.toFixed(1)}%`
  const current = rr(math.currentRR)
  const dead = lifecycle.status === 'already_played_out' || lifecycle.status === 'incomplete'
  const showReason = dead || lifecycle.status === 'late_drifted'

  return (
    <GroupCard style={{ gap: 12 }}>
      {header}

      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View
          style={{
            backgroundColor: badgeBg,
            borderRadius: radius.pill,
            paddingHorizontal: 9,
            paddingVertical: 3,
          }}
        >
          <Text style={[text.micro, { color: badgeFg, fontFamily: fonts.semibold }]}>{lifecycle.headline}</Text>
        </View>
        {current && !dead ? (
          <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
            {`R:R ${current}${drift ? ` · ${drift}` : ''}`}
          </Text>
        ) : null}
      </View>

      {showReason ? <Text style={[text.caption, { color: colors.textMuted }]}>{lifecycle.reason}</Text> : null}

      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 1 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Entry</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 19 }]}>{entryLabel}</Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Now</Text>
          <Text style={[tabular, { color: colors.text, fontFamily: fonts.bold, fontSize: 19 }]}>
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

      {marketSizing.leverageWarning && !dead ? (
        <Text style={[text.micro, { color: colors.riskyFg }]}>{marketSizing.leverageWarning}</Text>
      ) : null}

      {onChain.safetyLabel !== null || onChain.liquidityUsd !== null ? (
        <View
          style={{
            alignItems: 'center',
            borderTopColor: colors.hairline,
            borderTopWidth: 1,
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            paddingTop: 10,
          }}
        >
          {onChain.safetyLabel ? <SafetyPill compact label={toUiSafety(onChain.safetyLabel)} /> : null}
          {onChain.liquidityUsd !== null ? (
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
              {`Liq ${formatCompactUsd(onChain.liquidityUsd)}`}
            </Text>
          ) : null}
          {onChain.smartHolders && onChain.smartHolders > 0 ? (
            <Text style={[text.micro, tabular, { color: colors.safeFg }]}>{`${onChain.smartHolders} smart`}</Text>
          ) : null}
        </View>
      ) : null}
    </GroupCard>
  )
}
