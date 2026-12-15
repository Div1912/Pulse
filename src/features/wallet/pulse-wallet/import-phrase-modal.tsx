import { ShieldCheck } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'

import { addressOf, cleanMnemonic, isValidMnemonic, secretFromMnemonic } from '@/features/wallet/pulse-wallet/derive'
import { saveToVault } from '@/features/wallet/pulse-wallet/vault'
import { shortAddress } from '@/shared/format'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'

interface ImportPhraseModalProps {
  /** When set, refuses any phrase that derives a different address (preserves 1:1 account-wallet binding). */
  expectedAddress?: string | null
  onClose: () => void
  onImported: (address: string) => Promise<void> | void
  visible: boolean
}

/**
 * Imports a 12- or 24-word Solana recovery phrase (standard m/44'/501'/0'/0' path used by Phantom, Solflare & Jupiter)
 * directly into Android Keystore so trades and sends approve inside Pulse with zero external wallet popups.
 */
export function ImportPhraseModal({ expectedAddress, onClose, onImported, visible }: ImportPhraseModalProps) {
  const [phrase, setPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const words = phrase.trim() ? phrase.trim().split(/\s+/) : []
  const canSubmit = (words.length === 12 || words.length === 24) && !busy

  function handleClose() {
    if (busy) return
    setPhrase('')
    setError(null)
    onClose()
  }

  async function submit() {
    setError(null)
    const cleaned = cleanMnemonic(phrase)
    if (!isValidMnemonic(cleaned)) {
      setError('That is not a valid 12- or 24-word recovery phrase. Check spelling and word order.')
      return
    }
    setBusy(true)
    try {
      const secret = await secretFromMnemonic(cleaned)
      const derived = addressOf(secret)
      if (expectedAddress && derived !== expectedAddress) {
        setError(
          `That phrase belongs to ${shortAddress(derived)}, not your linked wallet ${shortAddress(expectedAddress)}.`,
        )
        return
      }
      await saveToVault(cleaned)
      setPhrase('')
      await onImported(derived)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not import this wallet. Check the phrase and try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassModal
      animationType="fade"
      eyebrow="Self-custody · Keystore"
      onClose={handleClose}
      placement="bottom"
      showClose={!busy}
      subtitle={
        expectedAddress
          ? `Matches ${shortAddress(expectedAddress)} · Phantom / Jupiter / Solflare`
          : 'Phantom, Jupiter, Solflare (12 or 24 words)'
      }
      title={expectedAddress ? 'Enable 1-tap in-app signing' : 'Import recovery phrase'}
      tone="accent"
      visible={visible}
    >
      <ScrollView
        contentContainerStyle={{ gap: 12, paddingBottom: 4 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        style={{ flexGrow: 0, flexShrink: 1 }}
      >
        <View
          style={{
            alignItems: 'center',
            backgroundColor: 'rgba(255,255,255,0.035)',
            borderColor: 'rgba(255,255,255,0.08)',
            borderRadius: radius.card,
            borderWidth: 1,
            flexDirection: 'row',
            gap: 10,
            padding: 12,
          }}
        >
          <ShieldCheck color={colors.accent} size={18} />
          <Text style={[text.micro, { color: colors.textMuted, flex: 1, lineHeight: 16 }]}>
            Stored only in your phone’s secure Keystore. Pulse servers never see your phrase or private key.
          </Text>
        </View>

        <View style={{ gap: 6 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.caption, { color: colors.textMuted }]}>Recovery phrase</Text>
            <Text style={[text.micro, tabular, { color: colors.textFaint }]}>{words.length} / 12 words</Text>
          </View>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            editable={!busy}
            multiline
            numberOfLines={4}
            onChangeText={(v) => {
              setError(null)
              setPhrase(v)
            }}
            placeholder="Enter your 12 or 24 words separated by spaces…"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              {
                backgroundColor: 'rgba(8,9,11,0.85)',
                borderColor: error ? colors.dangerFg : 'rgba(255,255,255,0.1)',
                borderRadius: radius.card,
                borderWidth: 1,
                color: colors.text,
                maxHeight: 132,
                minHeight: 92,
                padding: 14,
                textAlignVertical: 'top',
              },
            ]}
            value={phrase}
          />
        </View>

        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}

        <View style={{ gap: 8, paddingTop: 2 }}>
          <PrimaryButton
            disabled={!canSubmit}
            label={expectedAddress ? 'Verify & enable in-app signing' : 'Import & sign in'}
            loading={busy}
            onPress={() => void submit()}
          />
          <SecondaryButton disabled={busy} label="Cancel" onPress={handleClose} />
        </View>
      </ScrollView>
    </GlassModal>
  )
}
