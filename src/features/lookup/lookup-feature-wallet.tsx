import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { PortfolioView } from '@/features/portfolio/portfolio-feature-view'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton } from '@/shared/ui/button'
import { Screen } from '@/shared/ui/screen'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/** S15 Portfolio lookup: any Solana address, read-only. `.skr` names are not resolved yet. */
export function LookupFeatureWallet() {
  const router = useRouter()
  const [input, setInput] = useState('')
  const [address, setAddress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  function submit() {
    const value = input.trim()
    if (ADDRESS.test(value)) {
      setError(null)
      setAddress(value)
    } else {
      setAddress(null)
      setError(
        value.toLowerCase().endsWith('.skr')
          ? '.skr names can’t be looked up yet. Paste the wallet address instead.'
          : 'That doesn’t look like a Solana wallet address.',
      )
    }
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 4, marginLeft: -12 }}>
        <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))} />
        <Text style={[text.headline, { color: colors.text }]}>Look up a wallet</Text>
      </View>

      <View style={{ gap: 10, paddingTop: 8 }}>
        <TextInput
          accessibilityLabel="Wallet address"
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setInput}
          onSubmitEditing={submit}
          placeholder="Paste a wallet address"
          placeholderTextColor={colors.textFaint}
          returnKeyType="search"
          style={[
            text.body,
            {
              backgroundColor: colors.surface,
              borderRadius: radius.button,
              color: colors.text,
              height: 52,
              paddingHorizontal: 16,
            },
          ]}
          value={input}
        />
        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
        <PrimaryButton label="Look up" onPress={submit} />
      </View>

      {address ? (
        <View style={{ flex: 1, paddingTop: 16 }}>
          <Text style={[text.micro, { color: colors.textFaint }]}>Read-only · no trading from here</Text>
          <PortfolioView address={address} readOnly />
        </View>
      ) : null}
    </Screen>
  )
}
