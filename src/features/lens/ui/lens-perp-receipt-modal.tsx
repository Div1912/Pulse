import { Check, ExternalLink, X } from 'lucide-react-native'
import { useState } from 'react'
import { Linking, Modal, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { formatPerpPrice } from '@/features/perps/perp-format'
import type { PerpOpenQuote } from '@/shared/api/types'
import { shortAddress } from '@/shared/format'
import { colors, radius, SCREEN_MARGIN, tabular, text } from '@/shared/tokens'
import { PrimaryButton, SecondaryButton } from '@/shared/ui/button'
import { AppPressable } from '@/shared/ui/pressable'
import { useMoney } from '@/shared/use-money'

function ReceiptRow({ label, tone, value }: { label: string; value: string; tone?: string }) {
  return (
    <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 26 }}>
      <Text style={[text.caption, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[text.bodyStrong, tabular, { color: tone ?? colors.text }]}>{value}</Text>
    </View>
  )
}

export type PerpReceiptState =
  | {
      kind: 'review'
      quote: PerpOpenQuote
      symbol: string
      side: 'long' | 'short'
      takeProfit: number | null
      stopLoss: number | null
    }
  | { kind: 'signing'; symbol: string }
  | { kind: 'done'; symbol: string; signature: string | null; isLimit: boolean }

export function LensPerpReceiptModal({
  onClose,
  onConfirm,
  state,
}: {
  state: PerpReceiptState | null
  onClose: () => void
  onConfirm: (quote: PerpOpenQuote) => void
}) {
  const insets = useSafeAreaInsets()
  const money = useMoney()
  const [highLevConfirmed, setHighLevConfirmed] = useState(false)

  if (!state) return null

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible>
      <View style={{ backgroundColor: 'rgba(0,0,0,0.75)', flex: 1, justifyContent: 'flex-end' }}>
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.group,
            borderTopRightRadius: radius.group,
            gap: 14,
            paddingBottom: insets.bottom + 18,
            paddingHorizontal: SCREEN_MARGIN,
            paddingTop: 18,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={[text.headline, { color: colors.text }]}>
              {state.kind === 'done'
                ? state.isLimit
                  ? 'Limit order placed'
                  : 'Position opened'
                : state.kind === 'signing'
                  ? 'Confirm in wallet…'
                  : state.quote.execution === 'limit'
                    ? 'Review resting limit order'
                    : 'Review perp order'}
            </Text>
            {state.kind !== 'signing' ? (
              <AppPressable accessibilityLabel="Close receipt" onPress={onClose} style={{ padding: 6 }}>
                <X color={colors.textMuted} size={22} />
              </AppPressable>
            ) : null}
          </View>

          {state.kind === 'review' ? (
            <>
              <View
                style={{
                  backgroundColor: colors.surface2,
                  borderRadius: radius.card,
                  gap: 6,
                  padding: 14,
                }}
              >
                <ReceiptRow
                  label="Order"
                  tone={state.side === 'long' ? colors.safeFg : colors.dangerFg}
                  value={`${state.side.toUpperCase()} ${state.symbol} · ${state.quote.leverage}x`}
                />
                <ReceiptRow
                  label={state.quote.execution === 'limit' ? 'Limit entry (post-only)' : 'Est. mark entry'}
                  value={formatPerpPrice(state.quote.limitPrice ?? state.quote.markPrice)}
                />
                <ReceiptRow label="Margin (Phoenix USDC)" value={money(state.quote.marginUsd)} />
                <ReceiptRow label="Position size" value={money(state.quote.notionalUsd)} />
                <ReceiptRow
                  label="Attached Take-Profit"
                  tone={colors.safeFg}
                  value={state.takeProfit !== null ? formatPerpPrice(state.takeProfit) : 'Off'}
                />
                <ReceiptRow
                  label="Attached Stop-Loss"
                  tone={colors.dangerFg}
                  value={state.stopLoss !== null ? formatPerpPrice(state.stopLoss) : 'Off'}
                />
                {state.quote.liquidationPrice !== null ? (
                  <ReceiptRow label="Est. liquidation" value={formatPerpPrice(state.quote.liquidationPrice)} />
                ) : null}
              </View>

              <View
                style={{
                  backgroundColor: colors.surface2,
                  borderRadius: radius.card,
                  gap: 4,
                  padding: 12,
                }}
              >
                <ReceiptRow label="Phoenix venue fee" value={money(state.quote.feeUsd)} />
                <ReceiptRow label="Network fee" value="Paid in SOL by wallet" />
                <ReceiptRow label="Pulse fee" tone={colors.safeFg} value="$0.00" />
              </View>

              {state.quote.feeBudgetWarning ? (
                <Text style={[text.caption, { color: colors.riskyFg }]}>{state.quote.feeBudgetWarning}</Text>
              ) : null}

              {state.quote.secondConfirm ? (
                <AppPressable
                  onPress={() => setHighLevConfirmed((v) => !v)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.riskyBg,
                    borderRadius: radius.chip,
                    flexDirection: 'row',
                    gap: 10,
                    padding: 12,
                  }}
                >
                  <View
                    style={{
                      alignItems: 'center',
                      backgroundColor: highLevConfirmed ? colors.accent : 'transparent',
                      borderColor: colors.riskyFg,
                      borderRadius: 6,
                      borderWidth: 1.5,
                      height: 20,
                      justifyContent: 'center',
                      width: 20,
                    }}
                  >
                    {highLevConfirmed ? <Check color={colors.accentInk} size={14} /> : null}
                  </View>
                  <Text style={[text.caption, { color: colors.riskyFg, flex: 1 }]}>
                    {`I understand ${state.quote.leverage}x leverage can lose my entire ${money(state.quote.marginUsd)} margin.`}
                  </Text>
                </AppPressable>
              ) : null}

              <Text style={[text.micro, { color: colors.textFaint }]}>
                One wallet signature sets entry, take-profit, and stop-loss together on Phoenix.
              </Text>

              <PrimaryButton
                disabled={state.quote.secondConfirm && !highLevConfirmed}
                label="Confirm in wallet"
                onPress={() => onConfirm(state.quote)}
              />
            </>
          ) : state.kind === 'signing' ? (
            <View style={{ gap: 8, paddingVertical: 16 }}>
              <Text style={[text.body, { color: colors.textMuted, textAlign: 'center' }]}>
                Approve the transaction in your wallet and wait for Solana confirmation…
              </Text>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <Text style={[text.body, { color: colors.safeFg }]}>
                {state.isLimit
                  ? `Resting limit order + TP/SL placed on ${state.symbol}. It fills only if price returns to your entry.`
                  : `Opened ${state.symbol} with take-profit and stop-loss active on Phoenix.`}
              </Text>
              {state.signature ? (
                <AppPressable
                  onPress={() => void Linking.openURL(`https://solscan.io/tx/${state.signature}`)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surface2,
                    borderRadius: radius.chip,
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    padding: 12,
                  }}
                >
                  <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
                    {`Tx ${shortAddress(state.signature)}`}
                  </Text>
                  <ExternalLink color={colors.accent} size={15} />
                </AppPressable>
              ) : null}
              <SecondaryButton label="Done" onPress={onClose} />
            </View>
          )}
        </View>
      </View>
    </Modal>
  )
}
