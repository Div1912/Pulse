import { useStore } from '@nanostores/react'
import { useMobileWallet } from '@wallet-ui/react-native-kit'
import { useMemo } from 'react'

import { $session } from '@/features/auth/session-store'
import { isLocalPulseWallet, signOrderTransaction } from '@/features/swap/util/sign-order'
import { signMessageWith } from '@/features/wallet/pulse-wallet/sign'
import { getPulseSecret } from '@/features/wallet/pulse-wallet/vault'
import { $walletKind, seekerSignMessage } from '@/features/wallet/seeker-connect'

/**
 * Signing for flows beyond a swap (Jupiter orders): the wallet made inside Pulse (key on this phone), the Seeker wallet
 * through Seeker Connect when the user signed in with Seeker, otherwise the connected Mobile Wallet Adapter wallet.
 * The Pulse server never holds a key.
 */
export function useWalletSigner() {
  const { signMessage, signTransactions } = useMobileWallet()
  const kind = useStore($walletKind)
  const wallet = useStore($session)?.user.wallet ?? null

  return useMemo(
    () => ({
      /** Signs UTF-8 text; returns the wallet's output (the 64-byte signature is at its end). */
      async signText(textToSign: string): Promise<Uint8Array> {
        const bytes = new TextEncoder().encode(textToSign)
        if (isLocalPulseWallet(wallet)) {
          const signature = signMessageWith(await getPulseSecret(), bytes)
          return new Uint8Array([...bytes, ...signature])
        }
        if (kind === 'seeker' && wallet) return seekerSignMessage(wallet, bytes)
        return signMessage(bytes)
      },
      /** Signs a base64 transaction (a Jupiter deposit or withdrawal) and returns it as base64. */
      signBase64Transaction: (base64: string) => signOrderTransaction(base64, signTransactions),
    }),
    [kind, signMessage, signTransactions, wallet],
  )
}
