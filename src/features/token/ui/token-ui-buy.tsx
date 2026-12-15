import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { SlidersHorizontal } from 'lucide-react-native'
import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { TradeSettingsSheet } from '@/features/settings/trade-settings-sheet'
import { $tradeSettings } from '@/features/settings/trade-settings-store'
import { DangerConfirm } from '@/features/token/ui/token-ui-danger'
import { $buyPresets, resetBuyPresets, updateBuyPreset } from '@/features/trade/buy-presets'
import type { TokenDetail } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { useGuestGate } from '@/shared/ui/guest-gate'
import { AppPressable } from '@/shared/ui/pressable'

const MIN_BUY = 1
const MAX_BUY = 10_000

/** Editable buy presets + trade settings + Review (T1 & T2). */
export function TokenBuy({ token }: { token: TokenDetail }) {
  const router = useRouter()
  const presets = useStore($buyPresets)
  const settings = useStore($tradeSettings)
  const [preset, setPreset] = useState(presets[1] ?? presets[0] ?? 20)
  const [custom, setCustom] = useState('')
  const [confirmDanger, setConfirmDanger] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [editIndex, setEditIndex] = useState<number | null>(null)
  const [editValue, setEditValue] = useState('')
  const signedIn = useStore($session) !== null
  const { gate, open: openGate } = useGuestGate()

  const typed = custom.trim() === '' ? null : Number(custom)
  const amount = typed ?? preset
  const amountOk = Number.isFinite(amount) && amount >= MIN_BUY && amount <= MAX_BUY
  const shown = Number.isInteger(amount) ? String(amount) : amount.toFixed(2)

  const review = () => router.push(ROUTES.review(token.mint, token.symbol, Math.round(amount * 100) / 100))

  function saveEditedPreset() {
    if (editIndex === null) return
    const n = Number(editValue)
    if (Number.isFinite(n) && n >= MIN_BUY && n <= MAX_BUY) {
      updateBuyPreset(editIndex, n)
      setPreset(n)
      setCustom('')
    }
    setEditIndex(null)
  }

  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.headline, { color: colors.text }]}>Buy amount</Text>
        <AppPressable
          accessibilityLabel="Trade settings"
          onPress={() => setSettingsOpen(true)}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: radius.pill,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 5,
            paddingHorizontal: 10,
            paddingVertical: 5,
          }}
        >
          <SlidersHorizontal color={colors.textMuted} size={13} />
          <Text style={[text.micro, tabular, { color: colors.textMuted }]}>
            {settings.slippageMode === 'auto' ? 'Auto' : `${(settings.slippageBps / 100).toFixed(1)}%`} ·{' '}
            {settings.priorityLevel}
          </Text>
        </AppPressable>
      </View>

      {/* Editable preset chips (long-press any chip to edit) */}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {presets.map((val, idx) => {
          const active = typed === null && preset === val
          return (
            <AppPressable
              accessibilityLabel={`$${val} buy preset (long press to edit)`}
              key={`${idx}-${val}`}
              onLongPress={() => {
                setEditIndex(idx)
                setEditValue(String(val))
              }}
              onPress={() => {
                setPreset(val)
                setCustom('')
              }}
              style={{
                alignItems: 'center',
                backgroundColor: active ? colors.accent : colors.surface2,
                borderColor: active ? colors.accent : colors.hairline,
                borderRadius: radius.button,
                borderWidth: 1,
                height: 44,
                justifyContent: 'center',
              }}
              wrapperStyle={{ flex: 1 }}
            >
              <Text
                style={[
                  text.bodyStrong,
                  tabular,
                  { color: active ? colors.accentInk : colors.text, fontFamily: fonts.semibold, fontSize: 14 },
                ]}
              >
                {`$${val}`}
              </Text>
            </AppPressable>
          )
        })}
      </View>
      <Text style={[text.micro, { color: colors.textFaint, marginTop: -8 }]}>
        Long-press any preset button to customize
      </Text>

      <TextInput
        accessibilityLabel="Custom buy amount in dollars"
        keyboardType="decimal-pad"
        onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
        placeholder="Or type your own amount ($)"
        placeholderTextColor={colors.textFaint}
        style={[
          text.body,
          {
            backgroundColor: colors.surface2,
            borderColor: typed !== null ? colors.accent : 'transparent',
            borderRadius: radius.button,
            borderWidth: 1,
            color: colors.text,
            height: 48,
            paddingHorizontal: 14,
          },
        ]}
        value={custom}
      />
      {typed !== null && !amountOk ? (
        <Text
          style={[text.caption, { color: colors.riskyFg }]}
        >{`Enter an amount from $${MIN_BUY} to $${MAX_BUY.toLocaleString('en-US')}.`}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.body, { color: colors.textMuted }]}>Pulse fee</Text>
        <Text style={[text.body, tabular, { color: colors.text }]}>$0.00</Text>
      </View>
      <PrimaryButton
        disabled={!amountOk}
        label={amountOk ? `Review buy · $${shown}` : 'Enter an amount'}
        onPress={() => (!signedIn ? openGate() : token.label === 'danger' ? setConfirmDanger(true) : review())}
      />
      {gate}
      <DangerConfirm
        onBuyAnyway={() => {
          setConfirmDanger(false)
          review()
        }}
        onCancel={() => setConfirmDanger(false)}
        reason={token.reason}
        visible={confirmDanger}
      />
      <TradeSettingsSheet onClose={() => setSettingsOpen(false)} visible={settingsOpen} />
      <GlassModal onClose={() => setEditIndex(null)} visible={editIndex !== null}>
        <View style={{ gap: 12 }}>
          <Text style={[text.headline, { color: colors.text }]}>Edit preset button</Text>
          <TextInput
            autoFocus
            keyboardType="decimal-pad"
            onChangeText={(v) => setEditValue(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
            placeholder="Amount in USD"
            placeholderTextColor={colors.textFaint}
            style={[
              text.bodyStrong,
              tabular,
              {
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.button,
                borderWidth: 1,
                color: colors.text,
                height: 48,
                paddingHorizontal: 14,
              },
            ]}
            value={editValue}
          />
          <PrimaryButton label="Save preset" onPress={saveEditedPreset} />
          <TextButton
            label="Reset defaults ($10 / $25 / $50 / $100)"
            onPress={() => {
              resetBuyPresets()
              setEditIndex(null)
            }}
          />
        </View>
      </GlassModal>
    </View>
  )
}
