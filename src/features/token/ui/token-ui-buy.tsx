import { useState } from 'react'
import { Text, View } from 'react-native'

import { colors, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { ChoiceChips, type Choice } from '@/shared/ui/choice-chips'

const AMOUNTS: readonly Choice<number>[] = [10, 20, 50, 100].map((n) => ({ id: String(n), label: `$${n}`, value: n }))

/**
 * Buy amount + Review. Review opens the receipt (S6) once the swap flow is built; until then the button stays
 * off and says so, rather than pretending to trade.
 */
export function TokenBuy() {
  const [amount, setAmount] = useState(20)

  return (
    <View style={{ gap: 14 }}>
      <Text style={[text.headline, { color: colors.text }]}>Buy amount</Text>
      <ChoiceChips choices={AMOUNTS} onChange={setAmount} value={amount} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[text.body, { color: colors.textMuted }]}>Pulse fee</Text>
        <Text style={[text.body, tabular, { color: colors.text }]}>$0.00</Text>
      </View>
      <PrimaryButton disabled label={`Review buy · $${amount}`} onPress={() => undefined} />
      <Text style={[text.caption, { color: colors.textFaint, textAlign: 'center' }]}>
        Buying turns on in the next update.
      </Text>
    </View>
  )
}
