import { useRouter } from 'expo-router'
import { Laptop, Wallet } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'

import { updatePrefs } from '@/features/auth/session-store'
import { watch } from '@/features/lookup/watched-store'
import { PortfolioView } from '@/features/portfolio/portfolio-feature-view'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { GlassSurface } from '@/shared/ui/glass'
import { Screen } from '@/shared/ui/screen'

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * C4 "I already trade on desktop" first-run path (flow F1):
 * Lets a desktop trader either connect/restore their desktop wallet or paste a public address (no signing required)
 * to inspect holdings, Phoenix positions, and enter Pulse immediately.
 */
export default function DesktopOnboardingScreen() {
  const router = useRouter()
  const [input, setInput] = useState('')
  const [address, setAddress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function preview() {
    const clean = input.trim()
    if (!BASE58.test(clean)) {
      setAddress(null)
      setError('Paste a valid Solana wallet address from Phantom, Backpack, or Solflare.')
      return
    }
    setError(null)
    watch(clean)
    setAddress(clean)
  }

  function continueWithWatchOnly() {
    updatePrefs({ guest: true })
    router.replace(ROUTES.discover)
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6, marginLeft: -12, minHeight: 50 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.start))} />
        <Text style={[text.headline, { color: colors.text }]}>I already trade on desktop</Text>
      </View>

      <ScrollView
        contentContainerStyle={{ flexGrow: 1, gap: 14, paddingBottom: 24, paddingTop: 6 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <GlassSurface radius={20} style={{ gap: 10, padding: 16 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Laptop color={colors.accent} size={18} />
            <Text style={[text.bodyStrong, { color: colors.text }]}>Watch your desktop wallet (no signing)</Text>
          </View>
          <Text style={[text.caption, { color: colors.textMuted }]}>
            Paste your public Solana address to inspect your live spot holdings and Phoenix positions in read-only mode.
          </Text>
          <TextInput
            accessibilityLabel="Desktop Solana wallet address"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setInput}
            onSubmitEditing={preview}
            placeholder="Paste Phantom / Backpack / Solflare address"
            placeholderTextColor={colors.textFaint}
            returnKeyType="search"
            style={[
              text.body,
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
            value={input}
          />
          {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
          <PrimaryButton label="Inspect my desktop wallet" onPress={preview} />
        </GlassSurface>

        {address ? (
          <View style={{ flex: 1, gap: 10 }}>
            <Text style={[text.micro, { color: colors.accent }]}>
              Saved to your watch-only list · read-only preview below
            </Text>
            <PortfolioView address={address} readOnly />
            <PrimaryButton label="Continue into Pulse" onPress={continueWithWatchOnly} />
          </View>
        ) : (
          <GlassSurface radius={20} style={{ gap: 10, padding: 16 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
              <Wallet color={colors.text} size={18} />
              <Text style={[text.bodyStrong, { color: colors.text }]}>Or bring your wallet keys</Text>
            </View>
            <Text style={[text.caption, { color: colors.textMuted }]}>
              Connect your mobile wallet app or restore your existing 12/24-word recovery phrase directly on this
              device.
            </Text>
            <SecondaryButton label="Connect mobile wallet (MWA)" onPress={() => router.push(ROUTES.connect)} />
            <SecondaryButton label="Restore existing seed phrase" onPress={() => router.push(ROUTES.restoreWallet)} />
          </GlassSurface>
        )}
      </ScrollView>
    </Screen>
  )
}
