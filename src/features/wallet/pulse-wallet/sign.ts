import { ed25519 } from '@noble/curves/ed25519.js'
import {
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  type Address,
  type SignatureBytes,
} from '@solana/kit'

import { addressOf } from '@/features/wallet/pulse-wallet/derive'

/** Signature over a message (used for the sign-in message). */
export const signMessageWith = (secret: Uint8Array, message: Uint8Array): Uint8Array => ed25519.sign(message, secret)

/**
 * Adds this wallet's signature to a base64 transaction and returns it as base64. Other signatures already in it
 * (Jupiter's, the onboarder's) are kept. Refuses a transaction that does not list this wallet as a signer.
 */
export function signBase64TransactionWith(secret: Uint8Array, base64Transaction: string): string {
  const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(base64Transaction))
  const address = addressOf(secret) as Address
  if (!(address in transaction.signatures)) {
    throw new Error('This transaction does not ask for your Pulse wallet to sign it.')
  }
  const signature = ed25519.sign(new Uint8Array(transaction.messageBytes), secret) as SignatureBytes
  return getBase64EncodedWireTransaction({
    ...transaction,
    signatures: { ...transaction.signatures, [address]: signature },
  })
}
