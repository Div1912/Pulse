import { ChevronDown, ChevronUp } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'

import type { LensPlanCheck, LensPlanGrade, PerpFundingEstimate } from '@/shared/api/types'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { GroupCard } from '@/shared/ui/group-card'
import { AppPressable } from '@/shared/ui/pressable'

function gradeTone(grade: LensPlanGrade): { bg: string; fg: string } {
  if (grade === 'A') return { bg: colors.safeBg, fg: colors.safeFg }
  if (grade === 'B') return { bg: colors.surface2, fg: colors.text }
  if (grade === 'C') return { bg: colors.riskyBg, fg: colors.riskyFg }
  return { bg: colors.dangerBg, fg: colors.dangerFg }
}

function statusColor(status: 'pass' | 'warn' | 'fail'): string {
  if (status === 'pass') return colors.safeFg
  if (status === 'warn') return colors.riskyFg
  return colors.dangerFg
}

/** L2 & L6: Clean, collapsible Plan Check card. Shows grade + blockers up front; tap to inspect all checks. */
export function LensPlanCheckCard({
  fundingEstimate,
  money,
  planCheck,
}: {
  fundingEstimate?: PerpFundingEstimate | null
  money: (n: number) => string
  planCheck: LensPlanCheck
}) {
  const [expanded, setExpanded] = useState(false)
  const tone = gradeTone(planCheck.grade)
  const passCount = planCheck.checks.filter((c) => c.status === 'pass').length
  const issues = planCheck.checks.filter((c) => c.status !== 'pass')

  return (
    <GroupCard style={{ gap: 10 }}>
      <AppPressable
        accessibilityLabel="Toggle Plan Check details"
        onPress={() => setExpanded((v) => !v)}
        style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}
      >
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
          <View
            style={{
              alignItems: 'center',
              backgroundColor: tone.bg,
              borderRadius: radius.pill,
              height: 28,
              justifyContent: 'center',
              minWidth: 32,
              paddingHorizontal: 10,
            }}
          >
            <Text style={[text.label, { color: tone.fg, fontFamily: fonts.bold }]}>{planCheck.grade}</Text>
          </View>
          <View style={{ gap: 1 }}>
            <Text style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>Plan Check</Text>
            <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
              {planCheck.tradeNowBlocked
                ? `${issues.length} issue${issues.length === 1 ? '' : 's'} · blocked`
                : `${passCount}/${planCheck.checks.length} passed`}
            </Text>
          </View>
        </View>
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>{expanded ? 'Hide' : 'Details'}</Text>
          {expanded ? (
            <ChevronUp color={colors.textFaint} size={15} />
          ) : (
            <ChevronDown color={colors.textFaint} size={15} />
          )}
        </View>
      </AppPressable>

      {/* Always surface failing or warning items cleanly without hiding risk */}
      {!expanded && issues.length > 0 ? (
        <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 8 }}>
          {issues.map((item) => (
            <View
              key={item.id}
              style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}
            >
              <Text numberOfLines={1} style={[text.micro, { color: statusColor(item.status), flex: 1 }]}>
                {`${item.label}: ${item.detail}`}
              </Text>
              <Text style={[text.micro, tabular, { color: statusColor(item.status), fontFamily: fonts.semibold }]}>
                {item.valueText}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {expanded ? (
        <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 8, paddingTop: 8 }}>
          {planCheck.checks.map((item) => (
            <View key={item.id} style={{ gap: 2 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[text.caption, { color: colors.text }]}>{item.label}</Text>
                <Text style={[text.caption, tabular, { color: statusColor(item.status), fontFamily: fonts.semibold }]}>
                  {item.valueText}
                </Text>
              </View>
              {item.status !== 'pass' ? (
                <Text style={[text.micro, { color: colors.textMuted }]}>{item.detail}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {fundingEstimate ? (
        <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
          {fundingEstimate.direction === 'receive'
            ? `8h funding est. +${money(Math.abs(fundingEstimate.cost8hUsd))}`
            : `8h funding est. −${money(Math.abs(fundingEstimate.cost8hUsd))}`}
        </Text>
      ) : null}
    </GroupCard>
  )
}
