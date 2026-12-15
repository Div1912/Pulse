import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { Target, X } from 'lucide-react-native'
import { useState } from 'react'
import { Text, TextInput, View } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { api, ApiError } from '@/shared/api/client'
import type { TriggerCraft, TriggerSession } from '@/shared/api/types'
import { formatUsdPrice } from '@/shared/format'
import { colors, fonts, radius, tabular, text } from '@/shared/tokens'
import { PrimaryButton } from '@/shared/ui/button'
import { GlassModal } from '@/shared/ui/glass-modal'
import { AppPressable } from '@/shared/ui/pressable'

const EXPIRY_DAYS = [1, 7, 30, 90] as const

function fmtInput(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return ''
  return n >= 10 ? n.toFixed(2) : Number(n.toPrecision(4)).toString()
}

/** Spot Limit Buy / Sell sheet via Jupiter Trigger V2 single price orders (T3). */
export function LimitOrderSheet({
  currentPriceUsd,
  mint,
  onClose,
  symbol,
  visible,
}: {
  currentPriceUsd: number
  mint: string
  onClose: () => void
  symbol: string
  visible: boolean
}) {
  const session = useStore($session)
  const { signMessage, signTransactions } = useMobileWallet()
  const [side, setSide] = useState<'buy' | 'sell'>('buy')
  const [priceText, setPriceText] = useState(() => fmtInput(currentPriceUsd * 0.9))
  const [amountText, setAmountText] = useState('15')
  const [expiryDays, setExpiryDays] = useState<number>(30)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const shortcuts = side === 'buy' ? [-5, -10, -20] : [10, 25, 50]

  async function placeLimit() {
    setError(null)
    setStatusMsg(null)
    if (!session || session.user.local) return setError('Sign in to place a Jupiter limit order.')
    const triggerPriceUsd = Number(priceText)
    const amountUsd = Number(amountText)
    if (!Number.isFinite(triggerPriceUsd) || triggerPriceUsd <= 0) return setError('Enter a valid limit price.')
    if (!Number.isFinite(amountUsd) || amountUsd < 10) return setError('Jupiter limit orders require at least $10.')

    setBusy(true)
    try {
      setStatusMsg('Authenticating Jupiter Trigger session…')
      const ch = await api<{ challenge: string }>('/trigger/auth/challenge', { method: 'POST', token: session.token })
      const msgBytes = new TextEncoder().encode(ch.challenge)
      const sigBytes = await signMessage(msgBytes)
      const jupAuth = await api<TriggerSession>('/trigger/auth/verify', {
        body: { signature: Array.from(sigBytes) },
        method: 'POST',
        token: session.token,
      })

      setStatusMsg('Preparing vault deposit…')
      const crafted = await api<TriggerCraft>('/trigger/limit/craft', {
        body: { amountUsd, expiryDays, mint, side, triggerPriceUsd },
        headers: { 'x-jupiter-token': jupAuth.accessToken },
        method: 'POST',
        token: session.token,
      })

      setStatusMsg('Waiting for wallet approval…')
      const signed = await signOrderTransaction(crafted.transaction, signTransactions)
      setStatusMsg('Creating limit order on Jupiter…')
      await api('/trigger/limit/create', {
        body: { requestId: crafted.requestId, signedTransaction: signed },
        headers: { 'x-jupiter-token': jupAuth.accessToken },
        method: 'POST',
        token: session.token,
      })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      onClose()
    } catch (e) {
      if (isWalletCancel(e)) {
        setStatusMsg(null)
      } else {
        setError(e instanceof ApiError ? e.message : 'Could not create limit order. Try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassModal onClose={onClose} visible={visible}>
      <View style={{ gap: 12 }}>
        <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
            <Target color={colors.accent} size={18} />
            <Text style={[text.headline, { color: colors.text }]}>Limit order · {symbol}</Text>
          </View>
          <AppPressable accessibilityLabel="Close" onPress={onClose} style={{ padding: 6 }}>
            <X color={colors.textMuted} size={18} />
          </AppPressable>
        </View>

        <Text style={[text.caption, tabular, { color: colors.textMuted }]}>
          Market price {formatUsdPrice(String(currentPriceUsd))} · Jupiter Trigger V2 (min $10)
        </Text>

        {/* Buy / Sell switcher */}
        <View
          style={{
            backgroundColor: colors.surface2,
            borderColor: colors.hairline,
            borderRadius: 12,
            borderWidth: 1,
            flexDirection: 'row',
            padding: 3,
          }}
        >
          {(['buy', 'sell'] as const).map((s) => {
            const active = side === s
            return (
              <AppPressable
                key={s}
                onPress={() => {
                  setSide(s)
                  if (currentPriceUsd > 0) setPriceText(fmtInput(currentPriceUsd * (s === 'buy' ? 0.9 : 1.2)))
                }}
                style={{
                  alignItems: 'center',
                  backgroundColor: active ? (s === 'buy' ? colors.accentTint : colors.dangerBg) : 'transparent',
                  borderRadius: 9,
                  paddingVertical: 7,
                }}
                wrapperStyle={{ flex: 1 }}
              >
                <Text
                  style={[
                    text.micro,
                    {
                      color: active ? (s === 'buy' ? colors.accent : colors.dangerFg) : colors.textMuted,
                      fontFamily: fonts.semibold,
                    },
                  ]}
                >
                  {s === 'buy' ? `Limit buy ${symbol}` : `Limit sell ${symbol}`}
                </Text>
              </AppPressable>
            )
          })}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Limit price (USD)</Text>
          <TextInput
            keyboardType="decimal-pad"
            onChangeText={setPriceText}
            placeholder="0.00"
            placeholderTextColor={colors.textFaint}
            style={[
              text.bodyStrong,
              tabular,
              {
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.button,
                borderWidth: 1,
                color: colors.text,
                height: 46,
                paddingHorizontal: 14,
              },
            ]}
            value={priceText}
          />
          {currentPriceUsd > 0 ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {shortcuts.map((pct) => (
                <AppPressable
                  key={pct}
                  onPress={() => setPriceText(fmtInput(currentPriceUsd * (1 + pct / 100)))}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surface2,
                    borderColor: colors.hairline,
                    borderRadius: 10,
                    borderWidth: 1,
                    paddingVertical: 6,
                  }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text style={[text.micro, tabular, { color: pct > 0 ? colors.up : colors.down, fontWeight: '600' }]}>
                    {pct > 0 ? `+${pct}%` : `${pct}%`}
                  </Text>
                </AppPressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Amount (USD, min $10)</Text>
          <TextInput
            keyboardType="decimal-pad"
            onChangeText={setAmountText}
            placeholder="15"
            placeholderTextColor={colors.textFaint}
            style={[
              text.bodyStrong,
              tabular,
              {
                backgroundColor: colors.surface2,
                borderColor: colors.hairline,
                borderRadius: radius.button,
                borderWidth: 1,
                color: colors.text,
                height: 46,
                paddingHorizontal: 14,
              },
            ]}
            value={amountText}
          />
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[text.micro, { color: colors.textMuted }]}>Expiry</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {EXPIRY_DAYS.map((d) => {
              const active = expiryDays === d
              return (
                <AppPressable
                  key={d}
                  onPress={() => setExpiryDays(d)}
                  style={{
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.12)' : colors.surface2,
                    borderColor: active ? 'rgba(255,255,255,0.24)' : colors.hairline,
                    borderRadius: 10,
                    borderWidth: 1,
                    paddingVertical: 6,
                  }}
                  wrapperStyle={{ flex: 1 }}
                >
                  <Text style={[text.micro, tabular, { color: active ? colors.text : colors.textMuted }]}>{d}d</Text>
                </AppPressable>
              )
            })}
          </View>
        </View>

        {statusMsg ? <Text style={[text.caption, { color: colors.textMuted }]}>{statusMsg}</Text> : null}
        {error ? <Text style={[text.caption, { color: colors.dangerFg }]}>{error}</Text> : null}

        <PrimaryButton
          label={
            side === 'buy' ? `Place limit buy · $${amountText || '0'}` : `Place limit sell · $${amountText || '0'}`
          }
          loading={busy}
          onPress={() => void placeLimit()}
        />
      </View>
    </GlassModal>
  )
}
