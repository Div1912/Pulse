import * as Haptics from 'expo-haptics'
import { Eye, EyeOff, KeyRound, ShieldAlert, X } from 'lucide-react-native'
import { useEffect, useState } from 'react'
import { Modal, Pressable, ScrollView, Text, View } from 'react-native'

import { readPhrase } from '@/features/wallet/pulse-wallet/vault'
import { shortAddress } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { glass, Sheen } from '@/shared/ui/glass'
import { GlassIconButton } from '@/shared/ui/glass-button'
import { AppPressable } from '@/shared/ui/pressable'

interface RecoveryPhraseModalProps {
  address: string | null
  onClose: () => void
  visible: boolean
}

/**
 * Displays the user's 12-word Solana recovery phrase from Android Keystore behind a tap-to-reveal guard.
 * Uses standard m/44'/501'/0'/0' derivation so the phrase also restores in Phantom, Solflare, and Jupiter.
 */
export function RecoveryPhraseModal({ address, onClose, visible }: RecoveryPhraseModalProps) {
  const [words, setWords] = useState<string[] | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!visible) return
    let live = true
    readPhrase()
      .then((phrase) => {
        if (!live) return
        if (!phrase) {
          setError('No recovery phrase is stored on this phone. Import your phrase to restore it here.')
          return
        }
        setWords(phrase.trim().split(/\s+/))
      })
      .catch(() => {
        if (live) setError('Could not read the recovery phrase from secure storage.')
      })
    return () => {
      live = false
    }
  }, [visible])

  const close = () => {
    setWords(null)
    setRevealed(false)
    setError(null)
    onClose()
  }

  return (
    <Modal animationType="fade" onRequestClose={close} statusBarTranslucent transparent visible={visible}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: 'rgba(0,0,0,0.78)',
          flex: 1,
          justifyContent: 'center',
          paddingHorizontal: 20,
        }}
      >
        <Pressable onPress={close} style={{ bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 }} />
        <View
          style={[
            {
              backgroundColor: colors.surface,
              borderColor: glass.edge,
              borderRadius: radius.group,
              borderWidth: 1,
              gap: 14,
              maxHeight: '86%',
              overflow: 'hidden',
              padding: 20,
              width: '100%',
            },
            glass.shadow,
          ]}
        >
          <Sheen strength={0.14} />

          {/* Header */}
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.accentTint,
                  borderRadius: 12,
                  height: 36,
                  justifyContent: 'center',
                  width: 36,
                }}
              >
                <KeyRound color={colors.accent} size={18} />
              </View>
              <View>
                <Text style={[text.headline, { color: colors.text }]}>Recovery phrase</Text>
                {address ? (
                  <Text style={[text.micro, tabular, { color: colors.textMuted }]}>{shortAddress(address)}</Text>
                ) : null}
              </View>
            </View>
            <GlassIconButton accessibilityLabel="Close" icon={<X color={colors.text} size={18} />} onPress={close} />
          </View>

          <ScrollView contentContainerStyle={{ gap: 14 }} showsVerticalScrollIndicator={false}>
            {/* Security warning */}
            <View
              style={{
                backgroundColor: colors.riskyBg,
                borderColor: 'rgba(242,193,78,0.34)',
                borderRadius: 14,
                borderWidth: 1,
                flexDirection: 'row',
                gap: 10,
                padding: 12,
              }}
            >
              <ShieldAlert color={colors.riskyFg} size={18} style={{ marginTop: 1 }} />
              <Text style={[text.caption, { color: colors.riskyFg, flex: 1, lineHeight: 17 }]}>
                Write these words down in order and keep them offline. Anyone with this phrase controls your wallet —
                Pulse will never ask for it.
              </Text>
            </View>

            {error ? (
              <Text style={[text.body, { color: colors.dangerFg }]}>{error}</Text>
            ) : words ? (
              !revealed ? (
                <AppPressable
                  accessibilityLabel="Tap to reveal recovery phrase"
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
                    setRevealed(true)
                  }}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surface2,
                    borderColor: colors.hairline,
                    borderRadius: 16,
                    borderWidth: 1,
                    gap: 8,
                    justifyContent: 'center',
                    minHeight: 168,
                    padding: 20,
                  }}
                >
                  <Eye color={colors.accent} size={28} />
                  <Text style={[text.bodyStrong, { color: colors.text }]}>Tap to reveal 12 words</Text>
                  <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
                    Make sure nobody is looking at your screen or recording.
                  </Text>
                </AppPressable>
              ) : (
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {words.map((word, idx) => (
                      <View
                        key={`${idx}-${word}`}
                        style={{
                          alignItems: 'center',
                          backgroundColor: colors.surface2,
                          borderColor: colors.hairline,
                          borderRadius: 12,
                          borderWidth: 1,
                          flexDirection: 'row',
                          gap: 8,
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          width: '48%',
                        }}
                      >
                        <Text
                          style={[text.micro, tabular, { color: colors.textFaint, width: 18 }]}
                        >{`${idx + 1}.`}</Text>
                        <Text selectable style={[text.bodyStrong, { color: colors.text, fontSize: 14 }]}>
                          {word}
                        </Text>
                      </View>
                    ))}
                  </View>

                  <View
                    style={{
                      backgroundColor: colors.surface2,
                      borderColor: colors.hairline,
                      borderRadius: 12,
                      borderWidth: 1,
                      gap: 4,
                      padding: 10,
                    }}
                  >
                    <Text style={[text.micro, { color: colors.textFaint }]}>Long-press below to select & copy</Text>
                    <Text selectable style={[text.caption, { color: colors.text, fontFamily: 'monospace' }]}>
                      {words.join(' ')}
                    </Text>
                  </View>
                </View>
              )
            ) : (
              <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center', paddingVertical: 20 }]}>
                Unlocking secure storage…
              </Text>
            )}

            <Text style={[text.micro, { color: colors.textFaint, textAlign: 'center' }]}>
              Standard Solana path (m/44&apos;/501&apos;/0&apos;/0&apos;). Restores in Pulse, Phantom, Solflare &amp;
              Jupiter.
            </Text>
          </ScrollView>

          {revealed && words ? (
            <SecondaryButton
              icon={<EyeOff color={colors.text} size={16} />}
              label="Hide phrase"
              onPress={() => setRevealed(false)}
            />
          ) : null}
          <PrimaryButton label="Done" onPress={close} />
        </View>
      </View>
    </Modal>
  )
}
