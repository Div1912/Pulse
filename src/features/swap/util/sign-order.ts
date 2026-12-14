import { getBase64Encoder, getBase64EncodedWireTransaction, getTransactionDecoder } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'

import { $session } from '@/features/auth/session-store'
import { getPulseSecret, vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { signBase64TransactionWith } from '@/features/wallet/pulse-wallet/sign'
import { $walletKind, seekerSignBase64Transaction } from '@/features/wallet/seeker-connect'

/** True when the active session wallet is backed by the local Pulse Wallet stored in Android Keystore. */
export function isLocalPulseWallet(wallet: string | null = $session.get()?.user.wallet ?? null): boolean {
  if ($walletKind.get() === 'pulse') return true
  return wallet !== null && vaultAddress() === wallet
}

/**
 * Signs a base64 swap transaction and returns it as base64 for /swap/execute.
 * Uses the in-app Pulse Wallet directly (zero external app switch) whenever the active wallet is local.
 */
export async function signOrderTransaction(
  base64Transaction: string,
  signTransactions: ReturnType<typeof useMobileWallet>['signTransactions'],
) {
  // The wallet made inside Pulse signs on this phone, with the key kept in the phone's secure storage.
  if (isLocalPulseWallet()) return signBase64TransactionWith(await getPulseSecret(), base64Transaction)
  // Signed in with Seeker: the Seeker wallet signs, through Seeker Connect.
  if ($walletKind.get() === 'seeker') return seekerSignBase64Transaction(base64Transaction)
  const bytes = getBase64Encoder().encode(base64Transaction)
  const transaction = getTransactionDecoder().decode(bytes)
  const signed = await signTransactions(transaction)
  return getBase64EncodedWireTransaction(signed)
}
