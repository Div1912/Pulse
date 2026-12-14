import { createSignInMessageText } from '@solana/wallet-standard-util'

import { requestSiwsPayload, verifySiws } from '@/features/auth/auth-api'
import { saveSession } from '@/features/auth/session-store'
import { $googleToken } from '@/features/google/google-flow'
import { signMessageWith } from '@/features/wallet/pulse-wallet/sign'
import { getPulseSecret, vaultAddress } from '@/features/wallet/pulse-wallet/vault'
import { setWalletKind } from '@/features/wallet/seeker-connect'

/** Sign-in-with-Solana with the wallet on this phone: no wallet app opens, the key signs the server's message locally. */
export async function signInWithPulseWallet(): Promise<{ isNew: boolean }> {
  const address = vaultAddress()
  if (!address) throw new Error('There is no Pulse wallet on this phone.')
  const issued = await requestSiwsPayload()
  const message = new TextEncoder().encode(
    createSignInMessageText({ ...issued, address } as Parameters<typeof createSignInMessageText>[0]),
  )
  const signature = signMessageWith(await getPulseSecret(), message)
  const googleToken = $googleToken.get()
  const result = await verifySiws({
    address,
    ...(googleToken ? { googleToken } : {}),
    nonce: issued.nonce as string,
    signature: Array.from(signature),
    signedMessage: Array.from(message),
  })
  await saveSession({ token: result.token, user: result.user })
  setWalletKind('pulse')
  return { isNew: result.isNew }
}
