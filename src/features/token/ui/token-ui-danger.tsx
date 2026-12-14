import { ShieldAlert } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { GlassButton } from '@/shared/ui/glass-button'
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
    <GlassModal
      animationType="fade"
      eyebrow="Safety check"
      onClose={onCancel}
      placement="center"
      title="High risk token"
      tone="danger"
      visible={visible}
    >
      <View
        style={{
          alignItems: 'center',
          backgroundColor: colors.dangerBg,
          borderColor: 'rgba(248,98,116,0.34)',
          borderRadius: 16,
          borderWidth: 1,
          height: 44,
          justifyContent: 'center',
          width: 44,
        }}
      >
        <ShieldAlert color={colors.dangerFg} size={22} strokeWidth={2} />
      </View>

      <View
        style={{
          backgroundColor: 'rgba(248,98,116,0.08)',
          borderColor: 'rgba(248,98,116,0.22)',
          borderRadius: radius.card,
          borderWidth: 1,
          gap: 6,
          padding: 14,
        }}
      >
        <Text style={[text.bodyStrong, { color: colors.text, fontSize: 15, lineHeight: 21 }]}>
          {reason ?? 'This token failed Pulse’s safety check.'}
        </Text>
        <Text style={[text.body, { color: colors.textMuted }]}>You could lose all of this.</Text>
      </View>

      <PrimaryButton label="Cancel" onPress={onCancel} style={{ marginTop: 4 }} />
      <GlassButton
        label="Buy anyway"
        labelStyle={{ color: colors.dangerFg }}
        onPress={onBuyAnyway}
        style={{
          backgroundColor: 'rgba(248,98,116,0.12)',
          borderColor: 'rgba(248,98,116,0.28)',
          height: 48,
        }}
        variant="secondary"
      />
    </GlassModal>
  )
}
