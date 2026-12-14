import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { ScrollView, Text, TextInput, View } from 'react-native'
import Animated, { FadeInDown } from 'react-native-reanimated'

import { $watched, unwatch, watch } from '@/features/lookup/watched-store'

import { PortfolioView } from '@/features/portfolio/portfolio-feature-view'
import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { BackButton } from '@/shared/ui/back-button'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { shortAddress } from '@/shared/format'
import { GlassSurface } from '@/shared/ui/glass'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * S15 Portfolio lookup and watch-only: any Solana address, read-only. Saved wallets can be reopened with one tap, so
 * holdings and profit screens can be checked on real data without connecting or funding a wallet.
 */
export function LookupFeatureWallet() {
  const router = useRouter()
  const [input, setInput] = useState('')
  const [address, setAddress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const watched = useStore($watched)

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

      <Animated.View entering={FadeInDown.duration(240)} style={{ gap: 10, paddingTop: 8 }}>
        <GlassSurface blur={false} radius={radius.button}>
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
                color: colors.text,
                height: 52,
                paddingHorizontal: 16,
              },
            ]}
            value={input}
          />
        </GlassSurface>
        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}
        <PrimaryButton label="Look up" onPress={submit} />
        {watched.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {watched.map((a) => (
              <AppPressable
                accessibilityLabel={`Open watched wallet ${shortAddress(a)}`}
                key={a}
                onPress={() => {
                  setError(null)
                  setInput(a)
                  setAddress(a)
                }}
                style={{
                  backgroundColor: a === address ? colors.accentTint : colors.surface,
                  borderRadius: radius.button,
                  justifyContent: 'center',
                  minHeight: 40,
                  paddingHorizontal: 14,
                }}
              >
                <Text style={[text.label, { color: a === address ? colors.accent : colors.text }]}>
                  {shortAddress(a)}
                </Text>
              </AppPressable>
            ))}
          </ScrollView>
        ) : null}
      </Animated.View>

      {address ? (
        <View style={{ flex: 1, paddingTop: 16 }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.micro, { color: colors.textFaint }]}>Watch-only · no trading from here</Text>
            <TextButton
              label={watched.includes(address) ? 'Stop watching' : 'Watch'}
              onPress={() => (watched.includes(address) ? unwatch(address) : watch(address))}
            />
          </View>
          <PortfolioView address={address} readOnly />
        </View>
      ) : null}
    </Screen>
  )
}
