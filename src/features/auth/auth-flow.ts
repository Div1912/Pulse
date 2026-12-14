import type { SignInOutput, SignInPayload } from '@wallet-ui/react-native-kit'
import { AppState } from 'react-native'

import { requestSiwsPayload, verifySiws } from '@/features/auth/auth-api'
import { walletBytes } from '@/features/auth/wallet-bytes'
import { $prefs, saveSession, type User } from '@/features/auth/session-store'
import { $googleToken } from '@/features/google/google-flow'
import { setWalletKind } from '@/features/wallet/seeker-connect'
import { ApiError, isBackendConfigured } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'

type SignInFn = (payload: SignInPayload) => Promise<SignInOutput>

export type SignInResult = { isNew: boolean }

async function waitForForegroundResume() {
  if (AppState.currentState === 'active') return
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      sub.remove()
      resolve()
    }, 600)
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        clearTimeout(timer)
        sub.remove()
        resolve()
      }
    })
  })
}

/**
 * Single-step Sign-in-with-Solana: opens the wallet ONCE (authorize + sign_in_payload in a single MWA session),
 * verifies the signature on the Pulse server, and saves the session. Never opens two back-to-back wallet popups.
 */
export async function signInToPulse({
  chain,
  expectedAddress,
  signIn,
}: {
  chain: string
  expectedAddress?: string | null
  signIn: SignInFn
}): Promise<SignInResult> {
  if (isBackendConfigured) {
    const issued = await requestSiwsPayload()
    const payload: SignInPayload = expectedAddress ? { ...issued, address: expectedAddress } : issued
    const output = await signIn(payload)
    await waitForForegroundResume()
    const address = output.account.address.toString()
    if (expectedAddress && address !== expectedAddress) {
      throw new ApiError(
        'wallet_mismatch',
        `Your account uses wallet ${shortAddress(expectedAddress)}. Switch to that wallet and try again.`,
        409,
      )
    }
    const googleToken = $googleToken.get()
    const result = await verifySiws({
      address,
      ...(googleToken ? { googleToken } : {}),
      nonce: issued.nonce as string,
      signature: walletBytes(output.signature),
      signedMessage: walletBytes(output.signedMessage),
    })
    await saveSession({ token: result.token, user: result.user })
    setWalletKind('mwa')
    return { isNew: result.isNew }
  }

  if (!__DEV__) throw new ApiError('no-backend', 'Pulse is not available right now. Please try again later.', 0)

  const output = await signIn({
    ...(expectedAddress ? { address: expectedAddress } : {}),
    chainId: chain,
    domain: 'github.com',
    statement: 'Sign in to Pulse',
    uri: 'https://github.com/Div1912/Pulse',
    version: '1',
  })
  const address = output.account.address.toString()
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
  setWalletKind('mwa')
  return { isNew: !prefs.setupDone }
}
