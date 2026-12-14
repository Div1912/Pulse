import { CameraView, useCameraPermissions } from 'expo-camera'
import { X } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { Modal, ScrollView, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import type { LensDraftView, LensSide } from '@/shared/api/types'
import { colors, radius, SCREEN_MARGIN, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'

function entryToText(entry: LensDraftView['entry']): string {
  if (entry === null) return ''
  return Array.isArray(entry) ? `${entry[0]} - ${entry[1]}` : String(entry)
}

function parseEntryText(raw: string): LensDraftView['entry'] {
  const cleaned = raw.trim()
  if (!cleaned) return null
  const parts = cleaned.split(/\s*(?:-|–|to)\s*/i)
  if (parts.length === 2) {
    const a = Number(parts[0])
    const b = Number(parts[1])
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return a <= b ? [a, b] : [b, a]
    }
  }
  const n = Number(cleaned)
  return Number.isFinite(n) && n > 0 ? n : null
}

export function LensEditModal({
  draft,
  onClose,
  onSave,
  visible,
}: {
  visible: boolean
  draft: LensDraftView
  onClose: () => void
  onSave: (next: LensDraftView) => void
}) {
  const insets = useSafeAreaInsets()
  const [symbol, setSymbol] = useState(draft.symbolOrMint)
  const [side, setSide] = useState<LensSide>(draft.side)
  const [entryText, setEntryText] = useState(entryToText(draft.entry))
  const [targetsText, setTargetsText] = useState(draft.targets.join(', '))
  const [slText, setSlText] = useState(draft.stopLoss !== null ? String(draft.stopLoss) : '')
  const [levText, setLevText] = useState(draft.callerLeverage !== null ? String(draft.callerLeverage) : '')
  const [sourceText, setSourceText] = useState(draft.sourceTag ?? '')

  function save() {
    const sym = symbol.trim().replace(/^\$/, '')
    if (!sym) return
    const targets = targetsText
      .split(/[,/\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n > 0)
    const slNum = Number(slText.trim())
    const levNum = Number(levText.trim())
    onSave({
      ...draft,
      activeTargetIndex: 0,
      callerLeverage: Number.isFinite(levNum) && levNum >= 1 ? Math.round(levNum) : null,
      entry: parseEntryText(entryText),
      side,
      sourceTag: sourceText.trim() || null,
      stopLoss: Number.isFinite(slNum) && slNum > 0 ? slNum : null,
      symbolOrMint: sym.length >= 32 ? sym : sym.toUpperCase(),
      targets,
    })
    onClose()
  }

  const inputStyle = [
    text.body,
    tabular,
    {
      backgroundColor: colors.surface2,
      borderColor: colors.hairline,
      borderRadius: radius.chip,
      borderWidth: 1,
      color: colors.text,
      height: 44,
      paddingHorizontal: 12,
    },
  ]

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={visible}>
      <View style={{ backgroundColor: 'rgba(0,0,0,0.72)', flex: 1, justifyContent: 'flex-end' }}>
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.group,
            borderTopRightRadius: radius.group,
            maxHeight: '88%',
            paddingBottom: insets.bottom + 16,
            paddingHorizontal: SCREEN_MARGIN,
            paddingTop: 16,
          }}
        >
          <View
            style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}
          >
            <Text style={[text.headline, { color: colors.text }]}>Edit trade setup</Text>
            <AppPressable accessibilityLabel="Close editor" onPress={onClose} style={{ padding: 6 }}>
              <X color={colors.textMuted} size={22} />
            </AppPressable>
          </View>

          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 12 }} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 4 }}>
              <Text style={[text.micro, { color: colors.textMuted }]}>Token ticker or Solana mint</Text>
              <TextInput
                autoCapitalize="characters"
                onChangeText={setSymbol}
                placeholder="SOL, WIF, or mint address"
                placeholderTextColor={colors.textFaint}
                style={inputStyle}
                value={symbol}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['long', 'short'] as const).map((s) => {
                const active = side === s
                return (
                  <AppPressable
                    key={s}
                    onPress={() => setSide(s)}
                    style={{
                      alignItems: 'center',
                      backgroundColor: active ? (s === 'long' ? colors.safeBg : colors.dangerBg) : colors.surface2,
                      borderColor: active ? (s === 'long' ? colors.accent : colors.down) : colors.hairline,
                      borderRadius: radius.chip,
                      borderWidth: 1,
                      height: 42,
                      justifyContent: 'center',
                    }}
                    wrapperStyle={{ flex: 1 }}
                  >
                    <Text
                      style={[
                        text.label,
                        { color: active ? (s === 'long' ? colors.safeFg : colors.dangerFg) : colors.textMuted },
                      ]}
                    >
                      {s.toUpperCase()}
                    </Text>
                  </AppPressable>
                )
              })}
            </View>

            <View style={{ gap: 4 }}>
              <Text style={[text.micro, { color: colors.textMuted }]}>
                Entry price or range (leave empty for market)
              </Text>
              <TextInput
                keyboardType="numbers-and-punctuation"
                onChangeText={setEntryText}
                placeholder="e.g. 100 or 98 - 101"
                placeholderTextColor={colors.textFaint}
                style={inputStyle}
                value={entryText}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Targets (comma-separated)</Text>
                <TextInput
                  keyboardType="numbers-and-punctuation"
                  onChangeText={setTargetsText}
                  placeholder="110, 120"
                  placeholderTextColor={colors.textFaint}
                  style={inputStyle}
                  value={targetsText}
                />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Stop-loss</Text>
                <TextInput
                  keyboardType="decimal-pad"
                  onChangeText={setSlText}
                  placeholder="95"
                  placeholderTextColor={colors.textFaint}
                  style={inputStyle}
                  value={slText}
                />
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Caller leverage (optional)</Text>
                <TextInput
                  keyboardType="number-pad"
                  onChangeText={setLevText}
                  placeholder="e.g. 5"
                  placeholderTextColor={colors.textFaint}
                  style={inputStyle}
                  value={levText}
                />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[text.micro, { color: colors.textMuted }]}>Caller / channel tag</Text>
                <TextInput
                  autoCapitalize="none"
                  onChangeText={setSourceText}
                  placeholder="@caller"
                  placeholderTextColor={colors.textFaint}
                  style={inputStyle}
                  value={sourceText}
                />
              </View>
            </View>

            <PrimaryButton label="Update setup" onPress={save} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  )
}

export function LensCameraModal({
  onCapture,
  onClose,
  visible,
}: {
  visible: boolean
  onClose: () => void
  onCapture: (base64: string) => void
}) {
  const insets = useSafeAreaInsets()
  const [permission, requestPermission] = useCameraPermissions()
  const cameraRef = useRef<CameraView>(null)
  const [snapping, setSnapping] = useState(false)

  async function snap() {
    if (!cameraRef.current || snapping) return
    setSnapping(true)
    try {
      const photo = await cameraRef.current.takePictureAsync({ base64: true, quality: 0.65 })
      if (photo?.base64) {
        onCapture(photo.base64)
        onClose()
      }
    } finally {
      setSnapping(false)
    }
  }

  return (
    <Modal animationType="slide" onRequestClose={onClose} visible={visible}>
      <View style={{ backgroundColor: colors.bg, flex: 1, paddingTop: insets.top + 8 }}>
        <View
          style={{
            alignItems: 'center',
            flexDirection: 'row',
            justifyContent: 'space-between',
            paddingHorizontal: SCREEN_MARGIN,
            paddingVertical: 10,
          }}
        >
          <Text style={[text.headline, { color: colors.text }]}>Snap chart or signal</Text>
          <AppPressable accessibilityLabel="Close camera" onPress={onClose} style={{ padding: 6 }}>
            <X color={colors.text} size={24} />
          </AppPressable>
        </View>

        {!permission?.granted ? (
          <View style={{ flex: 1, gap: 12, justifyContent: 'center', paddingHorizontal: SCREEN_MARGIN }}>
            <Text style={[text.bodyStrong, { color: colors.text, textAlign: 'center' }]}>
              Point your camera at any TradingView position box or signal screen
            </Text>
            <PrimaryButton label="Allow camera" onPress={() => void requestPermission()} />
            <SecondaryButton label="Cancel" onPress={onClose} />
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <CameraView facing="back" ref={cameraRef} style={{ flex: 1 }} />
            <View
              style={{
                backgroundColor: colors.surface,
                gap: 10,
                paddingBottom: insets.bottom + 16,
                paddingHorizontal: SCREEN_MARGIN,
                paddingTop: 14,
              }}
            >
              <PrimaryButton label="Read setup from photo" loading={snapping} onPress={() => void snap()} />
            </View>
          </View>
        )}
      </View>
    </Modal>
  )
}
