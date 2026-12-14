import { useStore } from '@nanostores/react'
import { useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import * as Haptics from 'expo-haptics'
import { useState } from 'react'
import { Alert } from 'react-native'

import { $session } from '@/features/auth/session-store'
import { notifyLocalTransaction } from '@/features/alerts/notifications'
import { sendRegister, submitPerp } from '@/features/perps/perps-api'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { isWalletCancel } from '@/features/wallet/util/wallet-errors'
import { ApiError } from '@/shared/api/client'
import type { PerpSubmitResult, PerpTxResponse } from '@/shared/api/types'

/**
 * Build → wallet signs → Pulse sends and waits. Used for registering, adding or withdrawing USDC and closing.
 * Returns the result, or null when the person cancelled in the wallet.
 */
export function usePerpTx() {
  const session = useStore($session)
  const queryClient = useQueryClient()
  const { signTransactions } = useMobileWallet()
  const [busy, setBusy] = useState<string | null>(null)

  async function run(
    label: string,
    build: (token: string) => Promise<PerpTxResponse>,
    opts: { register?: boolean } = {},
  ): Promise<PerpSubmitResult | null> {
    if (!session) return null
    setBusy(label)
    try {
      const tx = await build(session.token)
      const signed = await signOrderTransaction(tx.transaction, signTransactions)
      const body = { requestId: tx.requestId, signedTransaction: signed }
      const result = opts.register ? await sendRegister(session.token, body) : await submitPerp(session.token, body)
      if (result.status === 'success') {
        notifyLocalTransaction({
          body: opts.register
            ? 'Your Phoenix perps account is ready for trading.'
            : 'Confirmed on Solana · tap to view in Perps.',
          id: result.signature,
          mint: 'PERPS',
          screen: 'perps',
          symbol: 'PERPS',
          title: opts.register ? 'Perps trading enabled' : `${label} confirmed`,
        })
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      } else
        Alert.alert(result.status === 'failed' ? 'It did not go through' : 'Not confirmed yet', result.message ?? '')
      void queryClient.invalidateQueries({ queryKey: ['perp-account'] })
      void queryClient.invalidateQueries({ queryKey: ['portfolio'] })
      void queryClient.invalidateQueries({ queryKey: ['alerts'] })
      return result
    } catch (error) {
      if (isWalletCancel(error)) return null
      Alert.alert(`Couldn’t ${label.toLowerCase()}`, error instanceof ApiError ? error.message : 'Please try again.')
      return null
    } finally {
      setBusy(null)
    }
  }

  return { busy, run }
}
