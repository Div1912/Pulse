import { Check, ChevronDown, Minus, TriangleAlert, X } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'

import type { ChecklistItem, ChecklistStatus, TokenDetail } from '@/shared/api/types'
import { formatCompactUsd } from '@/shared/format'
import { SPRING } from '@/shared/motion'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'

const LABELS: Record<TokenDetail['label'], SafetyLabel> = {
  danger: 'Danger',
  risky: 'Risky',
  safe: 'Safe',
  unknown: 'Unknown',
}

const STATUS: Record<ChecklistStatus, { color: string; Icon: typeof Check }> = {
  bad: { color: colors.down, Icon: X },
  ok: { color: colors.up, Icon: Check },
  unknown: { color: colors.textFaint, Icon: Minus },
  warn: { color: colors.riskyFg, Icon: TriangleAlert },
}

function Row({ item }: { item: ChecklistItem }) {
  const { color, Icon } = STATUS[item.status]
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 36 }}>
      <Icon color={color} size={18} strokeWidth={2} />
      <Text style={[text.body, { color: colors.text, flex: 1 }]}>{item.title}</Text>
      <Text style={[text.body, tabular, { color: colors.textMuted }]}>{item.detail}</Text>
    </View>
  )
}

/** Safety · Liquidity · Top 10 hold. Tapping the safety cell opens the full checklist inside the same card. */
export function TokenStats({ token }: { token: TokenDetail }) {
  const [open, setOpen] = useState(false)

  return (
    <Animated.View
      layout={LinearTransition.springify().stiffness(SPRING.stiffness).damping(SPRING.damping).mass(SPRING.mass)}
      style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: 16 }}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <AppPressable
          accessibilityLabel={`Safety check: ${LABELS[token.label]}. Tap for details.`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={{ flex: 1.2, gap: 6 }}
        >
          <Text style={[text.micro, { color: colors.textMuted }]}>Safety</Text>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
            <SafetyPill label={LABELS[token.label]} />
            {token.label === 'safe' && token.score !== null ? (
              <Text style={[text.label, tabular, { color: colors.textMuted }]}>{token.score}</Text>
            ) : null}
            <ChevronDown
              color={colors.textFaint}
              size={16}
              style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
            />
          </View>
        </AppPressable>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Liquidity</Text>
          <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{formatCompactUsd(token.liquidityUsd)}</Text>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Top 10 hold</Text>
          <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
            {token.top10Pct === null ? '—' : `${Math.round(token.top10Pct)}%`}
          </Text>
        </View>
      </View>

      {open ? (
        <Animated.View
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(120)}
          style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 2, marginTop: 14, paddingTop: 10 }}
        >
          {token.reason ? (
            <Text style={[text.label, { color: colors.text, paddingBottom: 6 }]}>{token.reason}</Text>
          ) : null}
          {token.checklist.map((item) => (
            <Row item={item} key={item.id} />
          ))}
          <Text style={[text.caption, { color: colors.textFaint, paddingTop: 8 }]}>
            This label is a check, not a promise. Tokens can still lose value.
          </Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}
