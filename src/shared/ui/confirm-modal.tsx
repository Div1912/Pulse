import type { LucideIcon } from 'lucide-react-native'
import { Text, View } from 'react-native'

import { colors, radius, text } from '@/shared/tokens'
import { GlassButton } from '@/shared/ui/glass-button'
import { GlassModal, type GlassModalTone } from '@/shared/ui/glass-modal'

export type ConfirmDialogState = {
  body: string
  cancelLabel?: string
  confirmLabel: string
  eyebrow?: string
  Icon?: LucideIcon
  onConfirm?: () => void
  title: string
  tone?: GlassModalTone
}

/**
 * Unified Pulse confirmation / notice dialog replacing stock native system Alert popups.
 * Styled to match Pulse's obsidian Liquid Glass cards with lime/coral badges and frosted pills.
 */
export function ConfirmModal({ onClose, state }: { onClose: () => void; state: ConfirmDialogState | null }) {
  if (!state) return null
  const tone = state.tone ?? 'default'
  const isDanger = tone === 'danger'
  const Icon = state.Icon

  return (
    <GlassModal
      animationType="fade"
      eyebrow={state.eyebrow}
      onClose={onClose}
      placement="center"
      title={state.title}
      tone={tone}
      visible
    >
      {Icon ? (
        <View
          style={{
            alignItems: 'center',
            backgroundColor: isDanger ? colors.dangerBg : colors.accentTint,
            borderColor: isDanger ? 'rgba(248,98,116,0.34)' : 'rgba(97,238,129,0.28)',
            borderRadius: 16,
            borderWidth: 1,
            height: 44,
            justifyContent: 'center',
            width: 44,
          }}
        >
          <Icon color={isDanger ? colors.dangerFg : colors.accent} size={21} strokeWidth={2} />
        </View>
      ) : null}

      <Text style={[text.body, { color: colors.textMuted, lineHeight: 20 }]}>{state.body}</Text>

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
        {state.onConfirm ? (
          <GlassButton
            label={state.cancelLabel ?? 'Cancel'}
            onPress={onClose}
            style={{ height: 48 }}
            variant="secondary"
            wrapperStyle={{ flex: 1 }}
          />
        ) : null}
        <GlassButton
          label={state.confirmLabel}
          labelStyle={isDanger ? { color: colors.dangerFg } : undefined}
          onPress={() => {
            const action = state.onConfirm
            onClose()
            action?.()
          }}
          style={
            isDanger
              ? {
                  backgroundColor: 'rgba(248,98,116,0.16)',
                  borderColor: 'rgba(248,98,116,0.36)',
                  borderRadius: radius.pill,
                  height: 48,
                }
              : { height: 48 }
          }
          tintColor={isDanger ? 'rgba(248,98,116,0.2)' : undefined}
          variant={isDanger ? 'secondary' : 'primary'}
          wrapperStyle={{ flex: 1 }}
        />
      </View>
    </GlassModal>
  )
}
