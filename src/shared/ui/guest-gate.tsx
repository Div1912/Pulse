import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'

import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'

/** Bottom sheet for guests who tap something that needs a wallet (buy, follow). Returns `open` and the sheet. */
export function useGuestGate() {
  const [visible, setVisible] = useState(false)
  const open = useCallback(() => setVisible(true), [])
  return { gate: <GuestGate onClose={() => setVisible(false)} visible={visible} />, open }
}

function GuestGate({ onClose, visible }: { onClose: () => void; visible: boolean }) {
  const router = useRouter()

  return (
    <GlassModal animationType="slide" onClose={onClose} placement="bottom" visible={visible}>
      <View style={{ gap: 6 }}>
        <Text style={[text.title, { color: colors.text }]}>Sign in to Pulse</Text>
        <Text style={[text.body, { color: colors.textMuted }]}>
          Create an account or sign in to trade, follow smart wallets and get alerts.
        </Text>
      </View>
      <PrimaryButton
        label="Sign up or sign in"
        onPress={() => {
          onClose()
          router.push(ROUTES.start)
        }}
      />
      <TextButton label="Not now" onPress={onClose} />
    </GlassModal>
  )
}
