import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

import { $session } from '@/features/auth/session-store'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { ApiError, api } from '@/shared/api/client'
import type { PulseMarketsResponse, PulsePositionsResponse } from '@/shared/api/types'

const MARKETS = ['pulse-markets']
const POSITIONS = ['pulse-positions']

/** Pulse Exclusive (Layer 2) markets and the signed-in person's positions, plus stake and claim/refund. */
export function usePulseMarkets() {
  const session = useStore($session)
  const token = session && !session.user.local ? session.token : null
  const { signTransactions } = useMobileWallet()
  const client = useQueryClient()

  const markets = useQuery({
    queryFn: () => api<PulseMarketsResponse>('/predict/pulse/markets'),
    queryKey: MARKETS,
    refetchInterval: 15_000,
    retry: (n, e) => !(e instanceof ApiError && e.status === 503) && n < 2,
  })
  const positions = useQuery({
    enabled: token !== null,
    queryFn: () => api<PulsePositionsResponse>('/predict/pulse/positions', { token }),
    queryKey: [...POSITIONS, token],
    refetchInterval: 20_000,
    retry: 1,
  })

  /** Server builds → wallet signs → server relays. Returns the transaction signature. */
  async function signAndSend(path: string, body: unknown) {
    const { transaction } = await api<{ transaction: string }>(path, { body, method: 'POST', token })
    const signed = await signOrderTransaction(transaction, signTransactions)
    const { signature } = await api<{ signature: string }>('/predict/pulse/send', {
      body: { transaction: signed },
      method: 'POST',
      token,
    })
    // The chain takes a moment; refresh pools and positions shortly after.
    setTimeout(() => {
      void client.invalidateQueries({ queryKey: MARKETS })
      void client.invalidateQueries({ queryKey: POSITIONS })
    }, 2500)
    return signature
  }

  const stake = useMutation({
    mutationFn: (input: { amountUsd: number; marketId: string; outcome: number }) =>
      signAndSend('/predict/pulse/stake', input),
  })
  const settle = useMutation({
    mutationFn: (input: { marketId: string; outcome: number }) => signAndSend('/predict/pulse/settle', input),
  })

  return { markets, positions, settle, signedIn: token !== null, stake }
}
