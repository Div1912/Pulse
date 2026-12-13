import { getBase64Encoder, getBase64EncodedWireTransaction, getTransactionDecoder } from '@solana/kit'
import type { useMobileWallet } from '@wallet-ui/react-native-kit'

/**
 * Opens the wallet to sign Jupiter's transaction and returns it as base64 for /swap/execute.
 * The transaction may be only partly signed on purpose: Jupiter adds its own signature when it executes.
 */
export async function signOrderTransaction(
  base64Transaction: string,
  signTransactions: ReturnType<typeof useMobileWallet>['signTransactions'],
) {
  const bytes = getBase64Encoder().encode(base64Transaction)
  const transaction = getTransactionDecoder().decode(bytes)
  const signed = await signTransactions(transaction)
  return getBase64EncodedWireTransaction(signed)
}
