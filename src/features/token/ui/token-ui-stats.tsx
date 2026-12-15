import { Check, ChevronDown, Minus, TriangleAlert, X } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated'

import type { ChecklistItem, ChecklistStatus, TokenDetail } from '@/shared/api/types'
import { formatCompactUsd } from '@/shared/format'
import { SPRING } from '@/shared/motion'
import { colors, tabular, text } from '@/shared/tokens'
import { AppPressable } from '@/shared/ui/pressable'
import { SafetyPill, type SafetyLabel } from '@/shared/ui/safety-pill'

const WSOL_MINT = 'So11111111111111111111111111111111111111112'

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

function Row({ item, last }: { item: ChecklistItem; last?: boolean }) {
  const { color, Icon } = STATUS[item.status]
  return (
    <View
      style={{
        alignItems: 'center',
        borderBottomColor: colors.hairline,
        borderBottomWidth: last ? 0 : 1,
        flexDirection: 'row',
        gap: 10,
        minHeight: 38,
        paddingVertical: 6,
      }}
    >
      <Icon color={color} size={16} strokeWidth={2.1} />
      <Text style={[text.caption, { color: colors.text, flexShrink: 0 }]}>{item.title}</Text>
      <Text style={[text.caption, tabular, { color: colors.textMuted, flex: 1, textAlign: 'right' }]}>
        {item.detail}
      </Text>
    </View>
  )
}

/** Risk check · Liquidity · Top 10 holders (with explicit WSOL distinction & protocol-aware checklist). */
export function TokenStats({ token }: { token: TokenDetail }) {
  const [open, setOpen] = useState(false)
  const isWsol = token.mint === WSOL_MINT

  return (
    <Animated.View
      layout={LinearTransition.springify().stiffness(SPRING.stiffness).damping(SPRING.damping).mass(SPRING.mass)}
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.hairline,
        borderRadius: 18,
        borderWidth: 1,
        padding: 15,
      }}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <AppPressable
          accessibilityLabel={`Risk check: ${LABELS[token.label]}. Tap for transparent breakdown.`}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen((value) => !value)}
          style={{ gap: 6 }}
          wrapperStyle={{ flex: 1.25 }}
        >
          <Text style={[text.micro, { color: colors.textMuted }]}>Risk check</Text>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 5 }}>
            <SafetyPill compact label={LABELS[token.label]} />
            {token.label === 'safe' && token.score !== null ? (
              <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{token.score}</Text>
            ) : null}
            <ChevronDown
              color={colors.textFaint}
              size={15}
              style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
            />
          </View>
        </AppPressable>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Liquidity</Text>
          <Text style={[text.bodyStrong, tabular, { color: colors.text, fontSize: 14.5 }]}>
            {formatCompactUsd(token.liquidityUsd)}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>{isWsol ? 'WSOL top 10' : 'Top 10'}</Text>
          <Text style={[text.bodyStrong, tabular, { color: colors.text, fontSize: 14.5 }]}>
            {token.top10Pct === null ? '—' : `${Math.round(token.top10Pct)}%`}
          </Text>
        </View>
      </View>

      {open ? (
        <Animated.View
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(120)}
          style={{ borderTopColor: colors.hairline, borderTopWidth: 1, marginTop: 12, paddingTop: 6 }}
        >
          {token.reason ? (
            <Text style={[text.caption, { color: colors.text, fontWeight: '600', paddingVertical: 6 }]}>
              {token.reason}
            </Text>
          ) : null}
          {token.checklist.map((item, idx) => (
            <Row item={item} key={item.id} last={idx === token.checklist.length - 1} />
          ))}
          <Text style={[text.micro, { color: colors.textFaint, lineHeight: 16, paddingTop: 8 }]}>
            {isWsol
              ? 'Metrics reflect SPL Wrapped SOL (WSOL) pool data. Native SOL has no mint authority and its supply is distributed across the Solana network.'
              : 'Verified wrapped, liquid staked, and regulated assets separate protocol controlled mints and DeFi vaults from unverified creator control.'}
          </Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  )
}
