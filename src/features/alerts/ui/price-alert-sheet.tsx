import * as Haptics from 'expo-haptics'
import { Bell, Trash2, X } from 'lucide-react-native'
import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { usePriceAlerts } from '@/features/alerts/data-access/use-price-alerts'
import { ApiError } from '@/shared/api/client'
import type { PriceAlert, PriceAlertDirection } from '@/shared/api/types'
import { formatUsdPrice } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'

const DIRECTIONS: readonly { id: PriceAlertDirection; label: string }[] = [
  { id: 'above', label: 'Above' },
  { id: 'below', label: 'Below' },
  { id: 'move_pct', label: 'Move %' },
]

function fmtInput(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return ''
  return n >= 10 ? n.toFixed(2) : Number(n.toPrecision(4)).toString()
}

export function PriceAlertSheet({
  currentPriceUsd,
  initialTargetPriceUsd,
  mint,
  onClose,
  symbol,
  visible,
}: {
  currentPriceUsd: number
  initialTargetPriceUsd?: number | null
  mint: string
  onClose: () => void
  symbol: string
  visible: boolean
}) {
  const { alerts, create, remove, signedIn } = usePriceAlerts()
  const defaultDirection: PriceAlertDirection =
    initialTargetPriceUsd && initialTargetPriceUsd > 0 && initialTargetPriceUsd < currentPriceUsd ? 'below' : 'above'
  const defaultPrice =
    initialTargetPriceUsd && initialTargetPriceUsd > 0
      ? fmtInput(initialTargetPriceUsd)
      : currentPriceUsd > 0
        ? fmtInput(currentPriceUsd * 1.1)
        : ''
  const [direction, setDirection] = useState<PriceAlertDirection>(defaultDirection)
  const [priceText, setPriceText] = useState(defaultPrice)
  const [pctText, setPctText] = useState('5')
  const [repeat, setRepeat] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [syncKey, setSyncKey] = useState('')
  const nextSyncKey = visible ? `${mint}:${initialTargetPriceUsd ?? ''}:${currentPriceUsd}` : ''
  if (visible && nextSyncKey !== syncKey) {
    setSyncKey(nextSyncKey)
    setError(null)
    setDirection(defaultDirection)
    setPriceText(defaultPrice)
  }

  const tokenAlerts = alerts.filter((a) => a.mint === mint)
  const quickOffsets = direction === 'above' ? [5, 10, 25] : [-5, -10, -20]

  async function submit() {
    setError(null)
    if (!signedIn) {
      setError('Sign in to set price alerts.')
      return
    }
    try {
      if (direction === 'move_pct') {
        const pct = Number(pctText)
        if (!Number.isFinite(pct) || pct < 0.5) return setError('Enter a percentage move of at least 0.5%.')
        await create.mutateAsync({
          currentPriceUsd,
          direction: 'move_pct',
          mint,
          pct,
          repeat,
          symbol,
          windowMin: 15,
        })
      } else {
        const targetPriceUsd = Number(priceText)
        if (!Number.isFinite(targetPriceUsd) || targetPriceUsd <= 0) return setError('Enter a valid target price.')
        await create.mutateAsync({
          currentPriceUsd,
          direction,
          mint,
          repeat,
          symbol,
          targetPriceUsd,
        })
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      onClose()
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save alert. Try again.')
    }
  }

  return (
    <GlassModal onClose={onClose} visible={visible}>
      <View style={{ gap: 14 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Bell color={colors.accent} size={18} />
            <Text style={[text.headline, { color: colors.text }]}>Price alert · {symbol}</Text>
          </View>
          <AppPressable accessibilityLabel="Close" onPress={onClose} style={{ padding: 6 }}>
            <X color={colors.textMuted} size={18} />
          </AppPressable>
        </View>

        <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
          Current price {formatUsdPrice(String(currentPriceUsd))}
        </Text>

        {/* Direction switcher */}
        <View
          style={{
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
          }}
        >
          {DIRECTIONS.map((d) => {
            const active = direction === d.id
            return (
              <AppPressable
                key={d.id}
                onPress={() => {
                  setDirection(d.id)
                  if (d.id === 'above' && currentPriceUsd > 0) setPriceText(fmtInput(currentPriceUsd * 1.1))
                  if (d.id === 'below' && currentPriceUsd > 0) setPriceText(fmtInput(currentPriceUsd * 0.9))
                }}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'transparent',
                  borderRadius: 9,
                  paddingVertical: 7,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={[
                    text.micro,
                    {
                      color: active ? colors.text : colors.textMuted,
                      fontFamily: active ? fonts.semibold : fonts.medium,
                    },
                  ]}
                >
                  {d.label}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        {direction === 'move_pct' ? (
          <View style={{ gap: 8 }}>
            <Text style={[text.micro, { color: colors.textMuted }]}>Alert on 15 min move (%)</Text>
            <TextInput
              keyboardType="decimal-pad"
              onChangeText={setPctText}
              placeholder="5"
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
              value={pctText}
            />
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            <Text style={[text.micro, { color: colors.textMuted }]}>Target price (USD)</Text>
            <TextInput
              keyboardType="decimal-pad"
              onChangeText={setPriceText}
              placeholder="0.00"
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
              value={priceText}
            />
            {currentPriceUsd > 0 ? (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {quickOffsets.map((pct) => (
                  <AppPressable
                    key={pct}
                    onPress={() => setPriceText(fmtInput(currentPriceUsd * (1 + pct / 100)))}
                    style={{
                      alignItems: 'center',
                      backgroundColor: colors.surface2,
                      borderColor: colors.hairline,
                      borderRadius: 10,
                      borderWidth: 1,
                      paddingVertical: 7,
                    }}
                    wrapperStyle={{ flex: 1 }}
                  >
                    <Text
                      style={[text.micro, tabular, { color: pct > 0 ? colors.up : colors.down, fontWeight: '600' }]}
                    >
                      {pct > 0 ? `+${pct}%` : `${pct}%`}
                    </Text>
                  </AppPressable>
                ))}
              </View>
            ) : null}
          </View>
        )}

        <AppPressable
          onPress={() => setRepeat((r) => !r)}
          style={{
            alignItems: 'center',
            backgroundColor: colors.surface2,
            borderColor: repeat ? colors.accentTint : colors.hairline,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: 12,
            paddingVertical: 10,
          }}
        >
          <View>
            <Text style={[text.caption, { color: colors.text }]}>Repeat alert</Text>
            <Text style={[text.micro, { color: colors.textMuted }]}>
              {repeat ? 'Re-arms after 15 min cooldown' : 'One-shot (disables after firing)'}
            </Text>
          </View>
          <Text style={[text.micro, { color: repeat ? colors.accent : colors.textFaint, fontFamily: fonts.semibold }]}>
            {repeat ? 'ON' : 'OFF'}
          </Text>
        </AppPressable>

        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}

        <PrimaryButton label="Save price alert" loading={create.isPending} onPress={() => void submit()} />

        {tokenAlerts.length > 0 ? (
          <View style={{ borderTopColor: colors.hairline, borderTopWidth: 1, gap: 6, paddingTop: 10 }}>
            <Text style={[text.micro, { color: colors.textMuted }]}>Active on {symbol}</Text>
            {tokenAlerts.slice(0, 4).map((a: PriceAlert) => (
              <View
                key={a.id}
                style={{
                  alignItems: 'center',
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  paddingVertical: 4,
                }}
              >
                <Text style={[text.caption, tabular, { color: a.enabled ? colors.text : colors.textFaint }]}>
                  {a.direction === 'move_pct'
                    ? `±${a.pct}% in ${a.windowMin ?? 15}m`
                    : `${a.direction === 'above' ? 'Above' : 'Below'} ${formatUsdPrice(String(a.targetPriceUsd ?? 0))}`}
                  {a.repeat ? ' · repeat' : ''}
                </Text>
                <AppPressable
                  accessibilityLabel="Delete price alert"
                  onPress={() => remove.mutate(a.id)}
                  style={{ padding: 4 }}
                >
                  <Trash2 color={colors.textMuted} size={15} />
                </AppPressable>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </GlassModal>
  )
}
