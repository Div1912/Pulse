import { useStore } from '@nanostores/react'
import { SlidersHorizontal, X } from 'lucide-react-native'
import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import {
  $tradeSettings,
  MAX_SLIPPAGE_BPS,
  MIN_SLIPPAGE_BPS,
  saveTradeSettings,
  WARN_SLIPPAGE_BPS,
  type PriorityLevel,
} from '@/features/settings/trade-settings-store'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'

const SLIPPAGE_PRESETS = [50, 100, 200, 500] as const // 0.5%, 1%, 2%, 5%
const PRIORITY_LEVELS: readonly { id: PriorityLevel; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High' },
]

export function TradeSettingsSheet({ onClose, visible }: { onClose: () => void; visible: boolean }) {
  const settings = useStore($tradeSettings)
  const [customPct, setCustomPct] = useState((settings.slippageBps / 100).toString())

  const currentBps = settings.slippageMode === 'auto' ? null : settings.slippageBps
  const highSlippage = currentBps !== null && currentBps > WARN_SLIPPAGE_BPS

  function applyCustomPct(raw: string) {
    const cleaned = raw.replace(',', '.').replace(/[^0-9.]/g, '')
    setCustomPct(cleaned)
    const pct = Number(cleaned)
    if (Number.isFinite(pct) && pct * 100 >= MIN_SLIPPAGE_BPS && pct * 100 <= MAX_SLIPPAGE_BPS) {
      saveTradeSettings({ slippageBps: Math.round(pct * 100), slippageMode: 'custom' })
    }
  }

  return (
    <GlassModal onClose={onClose} visible={visible}>
      <View style={{ gap: 14 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <SlidersHorizontal color={colors.accent} size={18} />
            <Text style={[text.headline, { color: colors.text }]}>Trade settings</Text>
          </View>
          <AppPressable accessibilityLabel="Close" onPress={onClose} style={{ padding: 6 }}>
            <X color={colors.textMuted} size={18} />
          </AppPressable>
        </View>

        {/* Slippage */}
        <View style={{ gap: 8 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Max slippage</Text>
            <Text style={[text.micro, tabular, { color: highSlippage ? colors.riskyFg : colors.text }]}>
              {settings.slippageMode === 'auto' ? 'Auto' : `${(settings.slippageBps / 100).toFixed(2)}%`}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <AppPressable
              onPress={() => saveTradeSettings({ slippageMode: 'auto' })}
              style={{
                alignItems: 'center',
                backgroundColor: settings.slippageMode === 'auto' ? colors.accentTint : colors.surface2,
                borderColor: settings.slippageMode === 'auto' ? 'rgba(97,238,129,0.4)' : colors.hairline,
                borderRadius: 10,
                borderWidth: 1,
                paddingVertical: 8,
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text
                style={[
                  text.micro,
                  {
                    color: settings.slippageMode === 'auto' ? colors.accent : colors.textMuted,
                    fontFamily: fonts.semibold,
                  },
                ]}
              >
                Auto
              </Text>
            </AppPressable>
            {SLIPPAGE_PRESETS.map((bps) => {
              const active = settings.slippageMode === 'custom' && settings.slippageBps === bps
              return (
                <AppPressable
                  key={bps}
                  onPress={() => {
                    setCustomPct((bps / 100).toString())
                    saveTradeSettings({ slippageBps: bps, slippageMode: 'custom' })
                  }}
                  style={{
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface2,
                    borderColor: active ? 'rgba(255,255,255,0.24)' : colors.hairline,
                    borderRadius: 10,
                    borderWidth: 1,
                    paddingVertical: 8,
                  }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text
                    style={[text.micro, tabular, { color: active ? colors.text : colors.textMuted, fontWeight: '600' }]}
                  >
                    {`${bps / 100}%`}
                  </Text>
                </AppPressable>
              )
            })}
          </View>
          <TextInput
            keyboardType="decimal-pad"
            onChangeText={applyCustomPct}
            placeholder="Custom slippage % (0.1 – 10)"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              tabular,
              {
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.button,
                borderWidth: 1,
                color: colors.text,
                height: 44,
                paddingHorizontal: 14,
              },
            ]}
            value={settings.slippageMode === 'custom' ? customPct : ''}
          />
          {highSlippage ? (
            <Text style={[text.micro, { color: colors.riskyFg }]}>
              High slippage (&gt; 3%) can result in worse fills on thin pools.
            </Text>
          ) : null}
        </View>

        {/* Priority fee */}
        <View style={{ gap: 8 }}>
          <Text style={[text.caption, { color: colors.textMuted }]}>Priority fee</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {PRIORITY_LEVELS.map((lv) => {
              const active = settings.priorityLevel === lv.id
              return (
                <AppPressable
                  key={lv.id}
                  onPress={() => saveTradeSettings({ priorityLevel: lv.id })}
                  style={{
                    alignItems: 'center',
                    backgroundColor: active ? colors.accentTint : colors.surface2,
                    borderColor: active ? 'rgba(97,238,129,0.4)' : colors.hairline,
                    borderRadius: 10,
                    borderWidth: 1,
                    paddingVertical: 8,
                  }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text
                    style={[
                      text.micro,
                      { color: active ? colors.accent : colors.textMuted, fontFamily: fonts.semibold },
                    ]}
                  >
                    {lv.label}
                  </Text>
                </AppPressable>
              )
            })}
          </View>
        </View>

        {/* MEV protection */}
        <AppPressable
          onPress={() => saveTradeSettings({ mevProtection: !settings.mevProtection })}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: settings.mevProtection ? colors.accentTint : colors.hairline,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[text.caption, { color: colors.text }]}>MEV protection</Text>
            <Text style={[text.micro, { color: colors.textMuted }]}>
              Routes swaps through protected Jupiter execution when supported
            </Text>
          </View>
          <Text
            style={[
              text.micro,
              { color: settings.mevProtection ? colors.accent : colors.textFaint, fontFamily: fonts.semibold },
            ]}
          >
            {settings.mevProtection ? 'ON' : 'OFF'}
          </Text>
        </AppPressable>

        <PrimaryButton label="Done" onPress={onClose} />
      </View>
    </GlassModal>
  )
}
