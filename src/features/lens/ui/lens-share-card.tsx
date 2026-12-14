import * as Sharing from 'expo-sharing'
import { X } from 'lucide-react-native'
import { type ComponentRef, useRef, useState } from 'react'
import { Alert, Modal, Share, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { captureRef } from 'react-native-view-shot'

import { createLensShare } from '@/features/lens/data-access/lens-api'
import { formatPerpPrice } from '@/features/perps/perp-format'
import { ApiError } from '@/shared/api/client'
import type { LensEvaluateResponse } from '@/shared/api/types'
import { colors, fonts, radius, SCREEN_MARGIN, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'

function fmtRR(v: number | null): string {
  return v !== null && Number.isFinite(v) ? `${v.toFixed(2)}x` : '—'
}

export function LensShareCardModal({
  ev,
  onClose,
  token,
  visible,
}: {
  visible: boolean
  ev: LensEvaluateResponse
  token?: string | null
  onClose: () => void
}) {
  const insets = useSafeAreaInsets()
  const cardRef = useRef<ComponentRef<typeof View>>(null)
  const [busy, setBusy] = useState<'image' | 'link' | null>(null)

  const entryLabel =
    ev.draft.entry === null
      ? 'Market'
      : Array.isArray(ev.draft.entry)
        ? `${formatPerpPrice(ev.draft.entry[0])}–${formatPerpPrice(ev.draft.entry[1])}`
        : formatPerpPrice(ev.draft.entry)

  async function shareCardImage() {
    setBusy('image')
    try {
      if (cardRef.current && (await Sharing.isAvailableAsync())) {
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' })
        await Sharing.shareAsync(uri, {
          dialogTitle: 'Share Pulse Trade Lens card',
          mimeType: 'image/png',
          UTI: 'public.png',
        })
        return
      }
      await shareDeepLink()
    } catch {
      // Dismissed share sheet.
    } finally {
      setBusy(null)
    }
  }

  async function shareDeepLink() {
    setBusy('link')
    try {
      const snap = await createLensShare(ev.draft, token)
      const tpTxt = ev.draft.targets.map((t) => formatPerpPrice(t)).join(' / ')
      const slTxt = ev.draft.stopLoss !== null ? formatPerpPrice(ev.draft.stopLoss) : 'None'
      await Share.share({
        message: `${snap.symbol} ${ev.draft.side.toUpperCase()} · Pulse Trade Lens\nEntry: ${entryLabel} | TP: ${tpTxt} | SL: ${slTxt}\nValidate live R:R in Pulse: ${snap.deepLink}`,
      })
    } catch (error) {
      Alert.alert('Could not share link', error instanceof ApiError ? error.message : 'Please try again.')
    } finally {
      setBusy(null)
    }
  }

  const toneColor =
    ev.lifecycle.status === 'valid_entry'
      ? colors.safeFg
      : ev.lifecycle.status === 'late_drifted' || ev.lifecycle.status === 'waiting_for_entry'
        ? colors.riskyFg
        : colors.dangerFg

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View style={{ backgroundColor: 'rgba(0,0,0,0.8)', flex: 1, justifyContent: 'flex-end' }}>
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.group,
            borderTopRightRadius: radius.group,
            gap: 14,
            paddingBottom: insets.bottom + 18,
            paddingHorizontal: SCREEN_MARGIN,
            paddingTop: 16,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>Share Trade Lens</Text>
            <AppPressable accessibilityLabel="Close share" onPress={onClose} style={{ padding: 6 }}>
              <X color={colors.textMuted} size={22} />
            </AppPressable>
          </View>

          <View
            collapsable={false}
            ref={cardRef}
            style={{
              backgroundColor: colors.bg,
              borderColor: colors.hairline,
              borderRadius: radius.group,
              borderWidth: 1,
              gap: 14,
              padding: 20,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.label, { color: colors.accent }]}>Pulse · Trade Lens</Text>
              <Text style={[text.micro, { color: toneColor }]}>{ev.lifecycle.headline}</Text>
            </View>

            <Text style={{ color: colors.text, fontFamily: fonts.serif, fontSize: 34, lineHeight: 38 }}>
              {`${ev.asset.symbol} ${ev.draft.side.toUpperCase()}`}
            </Text>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View
                style={{ backgroundColor: colors.surface, borderRadius: radius.chip, flex: 1, gap: 2, padding: 12 }}
              >
                <Text style={[text.micro, { color: colors.textMuted }]}>Original entry</Text>
                <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>{entryLabel}</Text>
                <Text style={[text.micro, tabular, { color: colors.textFaint }]}>
                  {`Plan R:R ${fmtRR(ev.math.originalRR)}`}
                </Text>
              </View>
              <View
                style={{ backgroundColor: colors.surface, borderRadius: radius.chip, flex: 1, gap: 2, padding: 12 }}
              >
                <Text style={[text.micro, { color: colors.textMuted }]}>Live market</Text>
                <Text style={[text.bodyStrong, tabular, { color: colors.text }]}>
                  {formatPerpPrice(ev.asset.priceUsd)}
                </Text>
                <Text style={[text.micro, tabular, { color: toneColor }]}>
                  {`Live R:R ${fmtRR(ev.math.currentRR)}`}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[text.caption, tabular, { color: colors.safeFg }]}>
                {`TP ${ev.math.activeTarget !== null ? formatPerpPrice(ev.math.activeTarget) : '—'}`}
              </Text>
              <Text style={[text.caption, tabular, { color: colors.dangerFg }]}>
                {`SL ${ev.draft.stopLoss !== null ? formatPerpPrice(ev.draft.stopLoss) : '—'}`}
              </Text>
            </View>

            <Text style={[text.micro, { color: colors.textFaint }]}>
              Data by CoinGecko · Know first, exit first · Not financial advice
            </Text>
          </View>

          <PrimaryButton label="Share PNG card" loading={busy === 'image'} onPress={() => void shareCardImage()} />
          <SecondaryButton
            disabled={busy !== null}
            label={busy === 'link' ? 'Creating link…' : 'Share live Pulse link'}
            onPress={() => void shareDeepLink()}
          />
        </View>
      </View>
    </Modal>
  )
}
