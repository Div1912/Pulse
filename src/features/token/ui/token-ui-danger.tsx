import { Text } from 'react-native'

import { colors, text } from '@/shared/tokens'
import { PrimaryButton, TextButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'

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
    <GlassModal animationType="fade" onClose={onCancel} placement="center" visible={visible}>
      <Text style={[text.title, { color: colors.dangerFg }]}>Danger</Text>
      <Text style={[text.body, { color: colors.text, fontSize: 16, lineHeight: 22 }]}>
        {reason ?? 'This token failed Pulse’s safety check.'}
      </Text>
      <Text style={[text.body, { color: colors.textMuted }]}>You could lose all of this.</Text>
      <PrimaryButton label="Cancel" onPress={onCancel} style={{ marginTop: 8 }} />
      <TextButton label="Buy anyway" onPress={onBuyAnyway} />
    </GlassModal>
  )
}
