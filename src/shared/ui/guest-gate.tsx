import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Text, View } from 'react-native'

import { ROUTES } from '@/shared/routes'
import { colors, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { PulseMark } from '@/shared/ui/pulse-mark'

/** Bottom sheet for guests who tap something that needs a wallet (buy, follow). Returns `open` and the sheet. */
export function useGuestGate() {
  const [visible, setVisible] = useState(false)
  const open = useCallback(() => setVisible(true), [])
  return { gate: <GuestGate onClose={() => setVisible(false)} visible={visible} />, open }
}

function GuestGate({ onClose, visible }: { onClose: () => void; visible: boolean }) {
  const router = useRouter()

  return (
    <GlassModal
      animationType="slide"
      eyebrow="Wallet required"
      onClose={onClose}
      placement="bottom"
      showClose
      title="Sign in to Pulse"
      tone="accent"
      visible={visible}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.accentTint,
          borderColor: 'rgba(97,238,129,0.28)',
          borderRadius: 16,
          borderWidth: 1,
          height: 44,
          justifyContent: 'center',
          width: 44,
        }}
      >
        <PulseMark color={colors.accent} size={22} />
      </View>
      <Text style={[text.body, { color: colors.textMuted, lineHeight: 20 }]}>
        Create an account or sign in to trade, follow smart wallets, and get real-time alerts.
      </Text>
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
