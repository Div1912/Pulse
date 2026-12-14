import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { Copy, Share2, X } from 'lucide-react-native'
import { useState } from 'react'
import { ScrollView, Share, Text, TextInput, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'

import { $session, displayName } from '@/features/auth/session-store'
import { receiveLink } from '@/features/pay/pay-link'
import { ROUTES } from '@/shared/routes'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { Avatar } from '@/shared/ui/avatar'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { Screen } from '@/shared/ui/screen'

const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
const ASSETS: readonly Choice<'sol' | 'usdc'>[] = [
  { id: 'usdc', label: 'USDC', value: 'usdc' },
  { id: 'sol', label: 'SOL', value: 'sol' },
]

/** Your payment QR: a Solana Pay request to your wallet, labelled with your Pulse ID, with an optional amount. */
export function ReceiveFeature() {
  const router = useRouter()
  const user = useStore($session)?.user ?? null
  const [amount, setAmount] = useState('')
  const [asset, setAsset] = useState<'sol' | 'usdc'>('usdc')
  const close = () => (router.canGoBack() ? router.back() : router.replace(ROUTES.discover))

  if (!user) {
    return (
      <Screen>
        <View style={{ flex: 1, gap: 8, justifyContent: 'center' }}>
          <Text style={[text.title, { color: colors.text }]}>Sign in to receive</Text>
        </View>
        <PrimaryButton label="Sign up or sign in" onPress={() => router.replace(ROUTES.start)} />
      </Screen>
    )
  }

  const name = displayName(user)
  const clean = /^\d+(\.\d{0,9})?$/.test(amount) && Number(amount) > 0 ? amount.replace(/\.$/, '') : ''
  const link = receiveLink(user.wallet, {
    amount: clean || undefined,
    label: user.handle ? `${user.handle}@pulse` : undefined,
    mint: clean && asset === 'usdc' ? USDC : null,
  })

  return (
    <Screen>
      <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 56 }}>
        <Text style={[text.headline, { color: colors.text }]}>Receive</Text>
        <AppPressable
          accessibilityLabel="Close"
          onPress={close}
          style={{ alignItems: 'center', height: 48, justifyContent: 'center', width: 48 }}
        >
          <X color={colors.text} size={24} />
        </AppPressable>
      </View>
      <ScrollView
        contentContainerStyle={{ alignItems: 'center', gap: 18, paddingBottom: 24, paddingTop: 8 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Avatar name={name} size={56} />
          <Text style={{ color: colors.text, fontFamily: fonts.bold, fontSize: 24 }}>{name}</Text>
        </View>
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: radius.group, padding: 18 }}>
          <QRCode backgroundColor="#FFFFFF" color="#131314" quietZone={4} size={220} value={link} />
        </View>
        <Text style={[text.caption, { color: colors.textMuted, textAlign: 'center' }]}>
          {clean ? `Asking for ${clean} ${asset === 'usdc' ? 'USDC' : 'SOL'}` : 'Scan with Pulse or any Solana wallet'}
        </Text>
        <Text selectable style={[text.caption, tabular, { color: colors.textFaint, textAlign: 'center' }]}>
          {user.wallet}
        </Text>

        <View
          style={{
            alignSelf: 'stretch',
            backgroundColor: colors.surface,
            borderRadius: radius.group,
            gap: 10,
            padding: 16,
          }}
        >
          <Text style={[text.bodyStrong, { color: colors.text }]}>Ask for an amount (optional)</Text>
          <TextInput
            accessibilityLabel="Amount to ask for"
            keyboardType="decimal-pad"
            onChangeText={setAmount}
            placeholder="0"
            placeholderTextColor={colors.textFaint}
            style={[
              text.body,
              tabular,
              {
                backgroundColor: colors.surface2,
                borderRadius: radius.button,
                color: colors.text,
                height: 48,
                paddingHorizontal: 14,
              },
            ]}
            value={amount}
          />
          <ChoiceChips choices={ASSETS} onChange={setAsset} value={asset} />
        </View>

        <View style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <SecondaryButton label="Copy address" onPress={() => void Share.share({ message: user.wallet })} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton
              label="Share"
              onPress={() =>
                void Share.share({
                  message: user.handle ? `Pay me on Pulse: ${user.handle}@pulse\n${link}` : link,
                })
              }
            />
          </View>
        </View>
        {!user.handle ? (
          <AppPressable
            onPress={() => router.push(ROUTES.account)}
            style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}
          >
            <Share2 color={colors.accent} size={16} />
            <Text style={[text.label, { color: colors.accent }]}>Pick a Pulse ID so friends can pay you by name</Text>
          </AppPressable>
        ) : null}
        <View style={{ alignItems: 'center', flexDirection: 'row', gap: 6 }}>
          <Copy color={colors.textFaint} size={14} />
          <Text style={[text.micro, { color: colors.textFaint }]}>Only send Solana tokens to this address.</Text>
        </View>
      </ScrollView>
    </Screen>
  )
}
