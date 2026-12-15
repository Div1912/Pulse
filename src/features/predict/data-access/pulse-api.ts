import { useStore } from '@nanostores/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMobileWallet } from '@wallet-ui/react-native-kit'

import { $session } from '@/features/auth/session-store'
import { signOrderTransaction } from '@/features/swap/util/sign-order'
import { ApiError, api } from '@/shared/api/client'
import type {
  PulseBalanceResponse,
  PulseFaucetResponse,
  PulseMarketsResponse,
  PulsePositionsResponse,
} from '@/shared/api/types'

const MARKETS = ['pulse-markets']
const POSITIONS = ['pulse-positions']
const BALANCE = ['pulse-balance']

/** Pulse Exclusive (Layer 2) markets, Devnet test balance + 1-tap faucet, positions, stake, and claim/refund. */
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
  const balance = useQuery({
    enabled: token !== null,
    queryFn: () => api<PulseBalanceResponse>('/predict/pulse/balance', { token }),
    queryKey: [...BALANCE, token],
    refetchInterval: 15_000,
    retry: 1,
  })

  /** Server builds → same Pulse wallet signs (no network switch!) → server relays to Devnet. */
  async function signAndSend(path: string, body: unknown) {
    const { transaction } = await api<{ transaction: string }>(path, { body, method: 'POST', token })
    const signed = await signOrderTransaction(transaction, signTransactions)
    const { signature } = await api<{ signature: string }>('/predict/pulse/send', {
      body: { transaction: signed },
      method: 'POST',
      token,
    })
    void client.invalidateQueries({ queryKey: MARKETS })
    void client.invalidateQueries({ queryKey: POSITIONS })
    void client.invalidateQueries({ queryKey: BALANCE })
    void client.invalidateQueries({ queryKey: ['history'] })
    void client.invalidateQueries({ queryKey: ['alerts'] })
    for (const ms of [1500, 4000]) {
      setTimeout(() => {
        void client.invalidateQueries({ queryKey: MARKETS })
        void client.invalidateQueries({ queryKey: POSITIONS })
        void client.invalidateQueries({ queryKey: BALANCE })
        void client.invalidateQueries({ queryKey: ['history'] })
        void client.invalidateQueries({ queryKey: ['alerts'] })
      }, ms)
    }
    return signature
  }

  const stake = useMutation({
    mutationFn: (input: { amountUsd: number; marketId: string; outcome: number }) =>
      signAndSend('/predict/pulse/stake', input),
  })
  const settle = useMutation({
    mutationFn: (input: { marketId: string; outcome: number }) => signAndSend('/predict/pulse/settle', input),
  })
  const faucet = useMutation({
    mutationFn: () =>
      api<PulseFaucetResponse>('/predict/pulse/faucet', { body: {}, method: 'POST', timeoutMs: 30_000, token }),
    onSuccess: (res) => {
      client.setQueryData<PulseBalanceResponse>([...BALANCE, token], (prev) =>
        prev
          ? { ...prev, cooldownSec: 300, devnetSol: res.devnetSol, testUsdc: res.testUsdc }
          : {
              cluster: 'devnet',
              cooldownSec: 300,
              devnetSol: res.devnetSol,
              faucetAvailable: true,
              maxStakeUsd: 1000,
              minStakeUsd: 1,
              testUsdc: res.testUsdc,
            },
      )
      void client.invalidateQueries({ queryKey: ['history'] })
      void client.invalidateQueries({ queryKey: ['alerts'] })
    },
  })

  return { balance, faucet, markets, positions, settle, signedIn: token !== null, stake }
}
