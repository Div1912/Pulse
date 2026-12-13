import { CameraView, useCameraPermissions } from 'expo-camera'
import * as Haptics from 'expo-haptics'
import { useRouter, type Href } from 'expo-router'
import { X } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { parsePayLink, type PayLink } from '@/features/pay/pay-link'
import { colors, radius, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'

const FRAME = 248

/** The Send screen, filled in from a scanned link. A link with an amount is a payment (fixed amount and receiver). */
function sendHref(link: Extract<PayLink, { kind: 'transfer' }>): Href {
  const q = new URLSearchParams({ to: link.to })
  if (link.amount) q.set('amount', link.amount)
  if (link.mint) q.set('mint', link.mint)
  if (link.references.length) q.set('references', link.references.join(','))
  if (link.memo) q.set('memo', link.memo)
  const label = [link.label, link.message].filter(Boolean).join(' · ')
  if (label) q.set('label', label)
  if (link.amount) q.set('pay', '1')
  return `/send?${q.toString()}` as Href
}

/** Scan & Pay: point at a Solana Pay QR, a wallet address QR or a Pulse ID; or paste the link. */
export function ScanFeature() {
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const [problem, setProblem] = useState<string | null>(null)
  const [pasted, setPasted] = useState('')
  const handled = useRef(false)

  function use(data: string) {
    if (handled.current) return
    const link = parsePayLink(data)
    if (!link) return setProblem('That QR is not a Solana payment, wallet address or Pulse ID.')
    if (link.kind === 'unsupported') return setProblem(link.reason)
    handled.current = true
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
    router.replace(sendHref(link))
  }

  const close = () => (router.canGoBack() ? router.back() : router.replace('/discover' as Href))

  return (
    <View style={{ backgroundColor: '#000', flex: 1 }}>
      {permission?.granted ? (
        <CameraView
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          facing="back"
          onBarcodeScanned={({ data }) => use(data)}
          style={StyleSheet.absoluteFill}
        />
      ) : null}

      <View style={{ flex: 1, paddingBottom: insets.bottom + 16, paddingHorizontal: 20, paddingTop: insets.top + 8 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
          <Text style={[text.headline, { color: colors.text }]}>Scan & Pay</Text>
          <AppPressable
            accessibilityLabel="Close"
            onPress={close}
            style={{
              alignItems: 'center',
              backgroundColor: 'rgba(0,0,0,0.4)',
              borderRadius: 24,
              height: 48,
              justifyContent: 'center',
              width: 48,
            }}
          >
            <X color={colors.text} size={24} />
          </AppPressable>
        </View>

        <View style={{ alignItems: 'center', flex: 1, justifyContent: 'center' }}>
          {permission?.granted ? (
            <View
              style={{ borderColor: colors.accent, borderRadius: 28, borderWidth: 3, height: FRAME, width: FRAME }}
            />
          ) : (
            <View style={{ gap: 12, width: '100%' }}>
              <Text style={[text.title, { color: colors.text }]}>Allow the camera</Text>
              <Text style={[text.body, { color: colors.textMuted }]}>
                Pulse uses the camera only to read payment QR codes.
              </Text>
              {permission && !permission.canAskAgain ? (
                <PrimaryButton label="Open settings" onPress={() => void Linking.openSettings()} />
              ) : (
                <PrimaryButton label="Allow camera" onPress={() => void requestPermission()} />
              )}
            </View>
          )}
          <Text style={[text.caption, { color: colors.textMuted, marginTop: 16, textAlign: 'center' }]}>
            Solana Pay QR, wallet address or name@pulse
          </Text>
        </View>

        {problem ? (
          <View
            style={{
              backgroundColor: colors.dangerBg,
              borderRadius: radius.card,
              gap: 4,
              marginBottom: 12,
              padding: 14,
            }}
          >
            <Text style={[text.caption, { color: colors.dangerFg }]}>{problem}</Text>
            <TextButton label="Scan again" onPress={() => setProblem(null)} style={{ alignItems: 'flex-start' }} />
          </View>
        ) : null}

        <View style={{ backgroundColor: 'rgba(28,28,30,0.92)', borderRadius: radius.group, gap: 10, padding: 14 }}>
          <TextInput
            accessibilityLabel="Paste a payment link"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setPasted}
            onSubmitEditing={() => use(pasted)}
            placeholder="Or paste a link, address or name@pulse"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              {
                backgroundColor: colors.surface2,
                borderRadius: radius.button,
                color: colors.text,
                height: 48,
                paddingHorizontal: 14,
              },
            ]}
            value={pasted}
          />
          {pasted ? <PrimaryButton label="Continue" onPress={() => use(pasted)} /> : null}
        </View>
      </View>
    </View>
  )
}
