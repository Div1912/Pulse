import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Modal, Pressable, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { ROUTES } from '@/shared/routes'
import { colors, radius, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'

/** Bottom sheet for guests who tap something that needs a wallet (buy, follow). Returns `open` and the sheet. */
export function useGuestGate() {
  const [visible, setVisible] = useState(false)
  const open = useCallback(() => setVisible(true), [])
  return { gate: <GuestGate onClose={() => setVisible(false)} visible={visible} />, open }
}

function GuestGate({ onClose, visible }: { onClose: () => void; visible: boolean }) {
  const router = useRouter()
  const insets = useSafeAreaInsets()

  return (
    <Modal animationType="slide" onRequestClose={onClose} statusBarTranslucent transparent visible={visible}>
      <Pressable
        accessibilityLabel="Close"
        onPress={onClose}
        style={{ backgroundColor: 'rgba(0,0,0,0.6)', flex: 1, justifyContent: 'flex-end' }}
      >
        <Pressable
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.card + 6,
            borderTopRightRadius: radius.card + 6,
            gap: 12,
            padding: 20,
            paddingBottom: insets.bottom + 20,
          }}
        >
          <View style={{ gap: 6 }}>
            <Text style={[text.title, { color: colors.text }]}>Connect your wallet</Text>
            <Text style={[text.body, { color: colors.textMuted }]}>to buy, follow wallets and get alerts.</Text>
          </View>
          <PrimaryButton
            label="Connect wallet"
            onPress={() => {
              onClose()
              router.push(ROUTES.connect)
            }}
          />
          <TextButton label="Not now" onPress={onClose} />
        </Pressable>
      </Pressable>
    </Modal>
  )
}
