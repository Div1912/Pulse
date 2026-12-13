import type { Account, SignInOutput, SignInPayload } from '@wallet-ui/react-native-kit'

import { requestSiwsPayload, verifySiws } from '@/features/auth/auth-api'
import { walletBytes } from '@/features/auth/wallet-bytes'
import { $prefs, saveSession, type User } from '@/features/auth/session-store'
import { setWalletKind } from '@/features/wallet/seeker-connect'
import { executeWalletSignIn } from '@/features/wallet/util/execute-wallet-sign-in'
import { createSignInSession } from '@/features/wallet/util/create-sign-in-session'
import { ApiError, isBackendConfigured } from '@/shared/api/client'

type SignInFn = (payload: SignInPayload) => Promise<SignInOutput>

export type SignInResult = { isNew: boolean }

/**
 * Sign-in = sign-up (PRODUCT.md §3). The wallet signs a free message; the server verifies it and creates the
 * account if the wallet is new.
 *
 * Dev builds without a configured server fall back to a phone-only session after the wallet has really signed,
 * so the screens can be built and tested before the backend exists. Release builds never do this.
 */
export async function signInToPulse({
  account,
  chain,
  signIn,
}: {
  account: Account
  chain: string
  signIn: SignInFn
}): Promise<SignInResult> {
  const address = account.address.toString()

  if (isBackendConfigured) {
    const issued = await requestSiwsPayload()
    const output = await signIn({ ...issued, address })
    const result = await verifySiws({
      address,
      nonce: issued.nonce as string,
      signature: walletBytes(output.signature),
      signedMessage: walletBytes(output.signedMessage),
    })
    await saveSession({ token: result.token, user: result.user })
    setWalletKind('mwa')
    return { isNew: result.isNew }
  }

  if (!__DEV__) throw new ApiError('no-backend', 'Pulse is not available right now. Please try again later.', 0)

  await executeWalletSignIn({
    account,
    // The wallet reports a generic CAIP-2 id; Pulse only runs on Solana chains.
    cluster: chain as `solana:${string}`,
    session: createSignInSession(),
    signIn,
    statement: 'Sign in to Pulse',
  })
  const prefs = $prefs.get()
  const user: User = {
    currency: prefs.currency,
    id: address,
    isGenesis: false,
    local: true,
    lossLimitUsd: prefs.lossLimitUsd,
    skrName: null,
    wallet: address,
  }
  await saveSession({ token: 'dev-local', user })
  return { isNew: !prefs.setupDone }
}
