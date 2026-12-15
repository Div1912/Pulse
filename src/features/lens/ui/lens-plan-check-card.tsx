import { Text, View } from 'react-native'

import type { LensPlanCheck, LensPlanGrade, PerpFundingEstimate } from '@/shared/api/types'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { GroupCard } from '@/shared/ui/group-card'

function gradeTone(grade: LensPlanGrade): { bg: string; fg: string } {
  if (grade === 'A') return { bg: colors.safeBg, fg: colors.safeFg }
  if (grade === 'B') return { bg: colors.accentTint, fg: colors.accent }
  if (grade === 'C') return { bg: colors.riskyBg, fg: colors.riskyFg }
  return { bg: colors.dangerBg, fg: colors.dangerFg }
}

function statusColor(status: 'pass' | 'warn' | 'fail'): string {
  if (status === 'pass') return colors.safeFg
  if (status === 'warn') return colors.riskyFg
  return colors.dangerFg
}

/** L2 & L6: Rule-based Plan Check card (Grade A–D, pass/warn/fail rows, tokens only). */
export function LensPlanCheckCard({
  fundingEstimate,
  money,
  planCheck,
}: {
  fundingEstimate?: PerpFundingEstimate | null
  money: (n: number) => string
  planCheck: LensPlanCheck
}) {
  const tone = gradeTone(planCheck.grade)
  return (
    <GroupCard style={{ gap: 10 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <Text style={[text.bodyStrong, { color: colors.text }]}>Plan Check</Text>
          <Text style={[text.micro, { color: colors.textMuted }]}>Rule-based · any fail blocks Trade now</Text>
        </View>
        <View
          style={{
            alignItems: 'center',
            backgroundColor: tone.bg,
            borderRadius: radius.pill,
            minWidth: 44,
            paddingHorizontal: 12,
            paddingVertical: 5,
          }}
        >
          <Text style={[text.bodyStrong, { color: tone.fg, fontFamily: fonts.bold }]}>Grade {planCheck.grade}</Text>
        </View>
      </View>

      {planCheck.tradeNowBlocked && planCheck.blockReason ? (
        <View
          style={{
            backgroundColor: colors.dangerBg,
            borderRadius: 12,
            paddingHorizontal: 10,
            paddingVertical: 8,
          }}
        >
          <Text style={[text.micro, { color: colors.dangerFg }]}>{planCheck.blockReason}</Text>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        {planCheck.checks.map((item) => (
          <View
            key={item.id}
            style={{
              alignItems: 'center',
              borderTopColor: colors.hairline,
              borderTopWidth: 1,
              flexDirection: 'row',
              gap: 8,
              justifyContent: 'space-between',
              paddingTop: 8,
            }}
          >
            <View style={{ alignItems: 'center', flex: 1, flexDirection: 'row', gap: 8 }}>
              <View
                style={{
                  backgroundColor: statusColor(item.status),
                  borderRadius: 99,
                  height: 7,
                  width: 7,
                }}
              />
              <View style={{ flex: 1 }}>
                <Text style={[text.label, { color: colors.text }]}>{item.label}</Text>
                <Text style={[text.micro, { color: colors.textMuted }]}>{item.detail}</Text>
              </View>
            </View>
            <Text style={[text.micro, tabular, { color: statusColor(item.status), fontFamily: fonts.semibold }]}>
              {item.valueText}
            </Text>
          </View>
        ))}
      </View>

      {fundingEstimate ? (
        <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
          {fundingEstimate.direction === 'receive'
            ? `Holding 8h receives ≈ ${money(Math.abs(fundingEstimate.cost8hUsd))} (estimate)`
            : `Holding 8h costs ≈ ${money(Math.abs(fundingEstimate.cost8hUsd))} (estimate)`}
        </Text>
      ) : null}
    </GroupCard>
  )
}
