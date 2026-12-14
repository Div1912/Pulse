import { getBase64Encoder, getBase64EncodedWireTransaction, getTransactionDecoder } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'

import { getPulseSecret } from '@/features/wallet/pulse-wallet/vault'
import { signBase64TransactionWith } from '@/features/wallet/pulse-wallet/sign'
import { $walletKind, seekerSignBase64Transaction } from '@/features/wallet/seeker-connect'

/**
 * Opens the wallet to sign Jupiter's transaction and returns it as base64 for /swap/execute.
 * The transaction may be only partly signed on purpose: Jupiter adds its own signature when it executes.
 */
export async function signOrderTransaction(
  base64Transaction: string,
  signTransactions: ReturnType<typeof useMobileWallet>['signTransactions'],
) {
  // The wallet made inside Pulse signs on this phone, with the key kept in the phone's secure storage.
  if ($walletKind.get() === 'pulse') return signBase64TransactionWith(await getPulseSecret(), base64Transaction)
  // Signed in with Seeker: the Seeker wallet signs, through Seeker Connect.
  if ($walletKind.get() === 'seeker') return seekerSignBase64Transaction(base64Transaction)
  const bytes = getBase64Encoder().encode(base64Transaction)
  const transaction = getTransactionDecoder().decode(bytes)
  const signed = await signTransactions(transaction)
  return getBase64EncodedWireTransaction(signed)
}
