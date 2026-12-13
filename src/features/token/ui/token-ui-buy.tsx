import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { DangerConfirm } from '@/features/token/ui/token-ui-danger'
import type { TokenDetail } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { useGuestGate } from '@/shared/ui/guest-gate'

const MIN_BUY = 1
const MAX_BUY = 10_000

const AMOUNTS: readonly Choice<number>[] = [10, 20, 50, 100].map((n) => ({ id: String(n), label: `$${n}`, value: n }))

/** Buy amount + Review. A Danger label asks once more (S7) before the receipt (S6). */
export function TokenBuy({ token }: { token: TokenDetail }) {
  const router = useRouter()
  const [preset, setPreset] = useState(20)
  const [custom, setCustom] = useState('')
  const [confirmDanger, setConfirmDanger] = useState(false)
  const signedIn = useStore($session) !== null
  const { gate, open: openGate } = useGuestGate()

  const typed = custom.trim() === '' ? null : Number(custom)
  const amount = typed ?? preset
  const amountOk = Number.isFinite(amount) && amount >= MIN_BUY && amount <= MAX_BUY
  const shown = Number.isInteger(amount) ? String(amount) : amount.toFixed(2)

  const review = () => router.push(ROUTES.review(token.mint, token.symbol, Math.round(amount * 100) / 100))

  return (
    <View style={{ gap: 14 }}>
      <Text style={[text.headline, { color: colors.text }]}>Buy amount</Text>
      <ChoiceChips
        choices={AMOUNTS}
        onChange={(n) => {
          setPreset(n)
          setCustom('')
        }}
        value={typed === null ? preset : -1}
      />
      <TextInput
        accessibilityLabel="Custom buy amount in dollars"
        keyboardType="decimal-pad"
        onChangeText={(v) => setCustom(v.replace(',', '.').replace(/[^0-9.]/g, ''))}
        placeholder="Or type your own amount ($)"
        placeholderTextColor={colors.textFaint}
        style={[
          text.body,
          {
            backgroundColor: colors.surface2,
            borderColor: typed !== null ? colors.accent : 'transparent',
            borderRadius: radius.button,
            borderWidth: 1,
            color: colors.text,
            height: 48,
            paddingHorizontal: 14,
          },
        ]}
        value={custom}
      />
      {typed !== null && !amountOk ? (
        <Text
          style={[text.caption, { color: colors.riskyFg }]}
        >{`Enter an amount from $${MIN_BUY} to $${MAX_BUY.toLocaleString('en-US')}.`}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.body, { color: colors.textMuted }]}>Pulse fee</Text>
        <Text style={[text.body, tabular, { color: colors.text }]}>$0.00</Text>
      </View>
      <PrimaryButton
        disabled={!amountOk}
        label={amountOk ? `Review buy · $${shown}` : 'Enter an amount'}
        onPress={() => (!signedIn ? openGate() : token.label === 'danger' ? setConfirmDanger(true) : review())}
      />
      {gate}
      <DangerConfirm
        onBuyAnyway={() => {
          setConfirmDanger(false)
          review()
        }}
        onCancel={() => setConfirmDanger(false)}
        reason={token.reason}
        visible={confirmDanger}
      />
    </View>
  )
}
