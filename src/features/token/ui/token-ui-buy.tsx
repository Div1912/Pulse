import { useStore } from '@nanostores/react'
import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Text, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { DangerConfirm } from '@/features/token/ui/token-ui-danger'
import type { TokenDetail } from '@/shared/api/types'
import { ROUTES } from '@/shared/routes'
import { colors, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'
import { useGuestGate } from '@/shared/ui/guest-gate'

const AMOUNTS: readonly Choice<number>[] = [10, 20, 50, 100].map((n) => ({ id: String(n), label: `$${n}`, value: n }))

/** Buy amount + Review. A Danger label asks once more (S7) before the receipt (S6). */
export function TokenBuy({ token }: { token: TokenDetail }) {
  const router = useRouter()
  const [amount, setAmount] = useState(20)
  const [confirmDanger, setConfirmDanger] = useState(false)
  const signedIn = useStore($session) !== null
  const { gate, open: openGate } = useGuestGate()

  const review = () => router.push(ROUTES.review(token.mint, token.symbol, amount))

  return (
    <View style={{ gap: 14 }}>
      <Text style={[text.headline, { color: colors.text }]}>Buy amount</Text>
      <ChoiceChips choices={AMOUNTS} onChange={setAmount} value={amount} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.body, { color: colors.textMuted }]}>Pulse fee</Text>
        <Text style={[text.body, tabular, { color: colors.text }]}>$0.00</Text>
      </View>
      <PrimaryButton
        label={`Review buy · $${amount}`}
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
