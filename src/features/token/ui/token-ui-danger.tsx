import { Modal, Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'

/** S7: repeats the exact reasons and makes Cancel the easy choice. "Buy anyway" counts for this buy only. */
export function DangerConfirm({
  onBuyAnyway,
  onCancel,
  reason,
  visible,
}: {
  onBuyAnyway: () => void
  onCancel: () => void
  reason: string | null
  visible: boolean
}) {
  return (
    <Modal animationType="fade" onRequestClose={onCancel} statusBarTranslucent transparent visible={visible}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: 'rgba(0,0,0,0.6)',
          flex: 1,
          justifyContent: 'center',
          padding: 24,
        }}
      >
        <View
          style={{
            alignSelf: 'stretch',
            backgroundColor: colors.surface,
            borderRadius: radius.card + 6,
            gap: 12,
            padding: 20,
          }}
        >
          <Text style={[text.title, { color: colors.dangerFg }]}>Danger</Text>
          <Text style={[text.body, { color: colors.text, fontSize: 16, lineHeight: 22 }]}>
            {reason ?? 'This token failed Pulse’s safety check.'}
          </Text>
          <Text style={[text.body, { color: colors.textMuted }]}>You could lose all of this.</Text>
          <PrimaryButton label="Cancel" onPress={onCancel} style={{ marginTop: 8 }} />
          <TextButton label="Buy anyway" onPress={onBuyAnyway} />
        </View>
      </View>
    </Modal>
  )
}
