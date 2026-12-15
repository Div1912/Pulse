import { AlertCircle, Check, Clock, HelpCircle, X } from 'lucide-react-native'
import { Text, View } from 'react-native'

import type { ReceiptState } from '@/shared/api/types'
import { colors, radius, text } from '@/shared/tokens'
import { TextButton } from '@/shared/ui/button'
import { PulseLoader } from '@/shared/ui/pulse-loader'

export interface ReceiptPresentation {
  label: string
  subtitle: string
  tone: 'accent' | 'danger' | 'muted' | 'risky'
}

/** Canonical user-facing wording across Swap, Perps, Lens, and Versus receipts (Phase 0.7). */
export function presentReceiptState(state: ReceiptState, customMessage?: string | null): ReceiptPresentation {
  switch (state) {
    case 'prepared':
      return {
        label: 'Ready to review',
        subtitle: customMessage ?? 'Check the numbers carefully before approving in your wallet.',
        tone: 'muted',
      }
    case 'signing':
      return {
        label: 'Waiting for wallet',
        subtitle: customMessage ?? 'Approve the transaction in your wallet to continue.',
        tone: 'muted',
      }
    case 'submitted':
      return {
        label: 'Submitted to Solana',
        subtitle: customMessage ?? 'Waiting for on-chain confirmation.',
        tone: 'risky',
      }
    case 'confirmed':
      return {
        label: 'Confirmed on Solana',
        subtitle: customMessage ?? 'Transaction landed on chain.',
        tone: 'accent',
      }
    case 'cancelled':
      return {
        label: 'Cancelled',
        subtitle: customMessage ?? 'You closed the wallet prompt. Nothing was sent.',
        tone: 'muted',
      }
    case 'failed':
      return {
        label: 'Did not go through',
        subtitle: customMessage ?? 'The transaction failed on chain. Check details before retrying.',
        tone: 'danger',
      }
    case 'unknown':
      return {
        label: 'Status unknown',
        subtitle: customMessage ?? 'Confirmation timed out. Check your wallet history before trying again.',
        tone: 'risky',
      }
  }
}

export function ReceiptStateBanner({
  message,
  onCheckAgain,
  state,
}: {
  message?: string | null
  onCheckAgain?: () => void
  state: ReceiptState
}) {
  const info = presentReceiptState(state, message)
  const bg =
    info.tone === 'accent'
      ? colors.accentTint
      : info.tone === 'danger'
        ? colors.dangerBg
        : info.tone === 'risky'
          ? colors.riskyBg
          : colors.surface2
  const fg =
    info.tone === 'accent'
      ? colors.accent
      : info.tone === 'danger'
        ? colors.dangerFg
        : info.tone === 'risky'
          ? colors.riskyFg
          : colors.textMuted

  const icon =
    state === 'signing' || state === 'submitted' ? (
      <PulseLoader color={fg} size="small" />
    ) : state === 'confirmed' ? (
      <Check color={fg} size={18} />
    ) : state === 'failed' ? (
      <AlertCircle color={fg} size={18} />
    ) : state === 'cancelled' ? (
      <X color={fg} size={18} />
    ) : state === 'unknown' ? (
      <HelpCircle color={fg} size={18} />
    ) : (
      <Clock color={fg} size={18} />
    )

  return (
    <View
      style={{
        backgroundColor: bg,
        borderRadius: radius.card,
        gap: 6,
        padding: 14,
      }}
    >
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
        {icon}
        <Text style={[text.bodyStrong, { color: fg, flex: 1 }]}>{info.label}</Text>
        {state === 'unknown' && onCheckAgain ? <TextButton label="Check again" onPress={onCheckAgain} /> : null}
      </View>
      <Text style={[text.caption, { color: colors.textMuted }]}>{info.subtitle}</Text>
    </View>
  )
}
