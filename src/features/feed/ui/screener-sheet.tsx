import { X } from 'lucide-react-native'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { DEFAULT_SCREENER_FILTER, resetScreenerFilter, saveScreenerFilter } from '@/features/feed/screener-store'
import type { ScreenerFilter } from '@/shared/api/types'
import { colors, fonts, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'

const LIQ_OPTIONS = [
  { label: 'Any', value: null },
  { label: '$50k+', value: 50_000 },
  { label: '$250k+', value: 250_000 },
  { label: '$1M+', value: 1_000_000 },
] as const

const CHANGE_OPTIONS = [
  { label: 'Any', value: null },
  { label: '> 0%', value: 0 },
  { label: '> +5%', value: 5 },
  { label: '> +15%', value: 15 },
] as const

const SAFETY_OPTIONS: readonly { id: NonNullable<ScreenerFilter['safety']>; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'safe_risky', label: 'No Danger' },
  { id: 'safe', label: 'Safe only' },
]

const SORT_OPTIONS: readonly { id: NonNullable<ScreenerFilter['sort']>; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'liquidity', label: 'Liquidity' },
  { id: 'change1h', label: '1h Move' },
  { id: 'score', label: 'Score' },
]

/** Markets Screener filter + sort bottom sheet (R1), persisted locally. */
export function ScreenerSheet({
  current,
  onClose,
  visible,
}: {
  current: ScreenerFilter
  onClose: () => void
  visible: boolean
}) {
  const [draft, setDraft] = useState<ScreenerFilter>(current)
  const [syncKey, setSyncKey] = useState('')
  const nextKey = visible ? JSON.stringify(current) : ''
  if (visible && nextKey !== syncKey) {
    setSyncKey(nextKey)
    setDraft(current)
  }

  return (
    <GlassModal onClose={onClose} visible={visible}>
      <View style={{ gap: 16 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View>
            <Text style={[text.bodyStrong, { color: colors.text, fontSize: 17 }]}>Market Screener</Text>
            <Text style={[text.caption, { color: colors.textMuted }]}>Filter & sort Solana markets</Text>
          </View>
          <AppPressable accessibilityLabel="Close screener" onPress={onClose} style={{ padding: 6 }}>
            <X color={colors.textMuted} size={18} />
          </AppPressable>
        </View>

        <ChipGroup
          label="Min liquidity"
          onPick={(v) => setDraft((d) => ({ ...d, minLiquidityUsd: v }))}
          options={LIQ_OPTIONS.map((o) => ({
            active: (draft.minLiquidityUsd ?? null) === o.value,
            label: o.label,
            value: o.value,
          }))}
        />

        <ChipGroup
          label="1h price change"
          onPick={(v) => setDraft((d) => ({ ...d, minChange1hPct: v }))}
          options={CHANGE_OPTIONS.map((o) => ({
            active: (draft.minChange1hPct ?? null) === o.value,
            label: o.label,
            value: o.value,
          }))}
        />

        <ChipGroup
          label="Safety filter"
          onPick={(v) => setDraft((d) => ({ ...d, safety: v }))}
          options={SAFETY_OPTIONS.map((o) => ({
            active: (draft.safety ?? 'all') === o.id,
            label: o.label,
            value: o.id,
          }))}
        />

        <ChipGroup
          label="Sort by"
          onPick={(v) => setDraft((d) => ({ ...d, sort: v }))}
          options={SORT_OPTIONS.map((o) => ({
            active: (draft.sort ?? 'default') === o.id,
            label: o.label,
            value: o.id,
          }))}
        />

        <View style={{ flexDirection: 'row', gap: 10, paddingTop: 4 }}>
          <View style={{ flex: 1 }}>
            <SecondaryButton
              label="Reset"
              onPress={() => {
                setDraft(DEFAULT_SCREENER_FILTER)
                resetScreenerFilter()
                onClose()
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Apply"
              onPress={() => {
                saveScreenerFilter(draft)
                onClose()
              }}
            />
          </View>
        </View>
      </View>
    </GlassModal>
  )
}

function ChipGroup<T>({
  label,
  onPick,
  options,
}: {
  label: string
  onPick: (value: T) => void
  options: { active: boolean; label: string; value: T }[]
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={[text.micro, { color: colors.textMuted }]}>{label}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {options.map((opt) => (
          <AppPressable
            key={opt.label}
            onPress={() => onPick(opt.value)}
            style={{
              backgroundColor: opt.active ? colors.accentTint : colors.surface,
              borderColor: opt.active ? colors.accent : colors.hairline,
              borderRadius: 999,
              borderWidth: 1,
              paddingHorizontal: 12,
              paddingVertical: 7,
            }}
          >
            <Text
              style={[
                text.micro,
                {
                  color: opt.active ? colors.accent : colors.text,
                  fontFamily: opt.active ? fonts.semibold : fonts.medium,
                },
              ]}
            >
              {opt.label}
            </Text>
          </AppPressable>
        ))}
      </View>
    </View>
  )
}
