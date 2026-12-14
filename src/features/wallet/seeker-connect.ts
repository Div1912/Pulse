import { SeekerConnect, SeekerConnectError, type WalletAvailability } from '@solana-mobile/seeker-connect-react-native'
import { getBase64Decoder, getBase64Encoder } from '@solana/kit'
import { atom } from 'nanostores'
import { Platform } from 'react-native'

import { requestSiwsPayload, verifySiws } from '@/features/auth/auth-api'
import { saveSession } from '@/features/auth/session-store'
import { $googleToken } from '@/features/google/google-flow'
import { ApiError } from '@/shared/api/client'
import { shortAddress } from '@/shared/format'
import { kv } from '@/shared/storage'

/**
 * Seeker Connect (plan §07): a one-tap "Sign in with Seeker" button that opens the Seeker wallet with no wallet chooser.
 * It runs on Mobile Wallet Adapter underneath, so every other wallet keeps using the normal Connect flow.
 *
 * The rest of the app asks `$walletKind` which path signs: 'seeker' after signing in with Seeker, 'pulse' for the wallet
 * made inside Pulse, else 'mwa'.
 */
export type WalletKind = 'mwa' | 'seeker' | 'pulse'

const KIND_KEY = 'pulse.wallet-kind'
const storedKind = kv.getString(KIND_KEY)
export const $walletKind = atom<WalletKind>(storedKind === 'seeker' || storedKind === 'pulse' ? storedKind : 'mwa')

export function setWalletKind(kind: WalletKind) {
  kv.set(KIND_KEY, kind)
  $walletKind.set(kind)
}

// Mobile Wallet Adapter needs an absolute https identity; the Seeker wallet ends sessions for custom schemes.
const IDENTITY = { icon: 'favicon.ico', name: 'Pulse', uri: 'https://github.com/Div1912/Pulse' }

let configured: Promise<void> | null = null
function configure() {
  configured ??= SeekerConnect.configure({ chain: 'solana:mainnet', identity: IDENTITY }).catch((error: unknown) => {
    configured = null
    throw error
  })
  return configured
}

/** 'certified' on a Seeker with its wallet; the button only shows then. Never throws. */
export async function seekerAvailability(): Promise<WalletAvailability> {
  if (Platform.OS !== 'android') return 'none'
  try {
    await configure()
    return await SeekerConnect.walletAvailability()
  } catch {
    return 'none'
  }
}

/** Connect and Sign-in-with-Solana in one wallet launch, verified by the Pulse server like the normal flow. */
export async function signInWithSeeker(expectedAddress?: string | null): Promise<{ isNew: boolean }> {
  await configure()
  const issued = await requestSiwsPayload()
  const output = await SeekerConnect.signIn({
    chainId: issued.chainId,
    domain: issued.domain,
    expirationTime: issued.expirationTime,
    issuedAt: issued.issuedAt,
    nonce: issued.nonce,
    notBefore: issued.notBefore,
    requestId: issued.requestId,
    resources: issued.resources ? [...issued.resources] : undefined,
    statement: issued.statement,
    uri: issued.uri,
    version: issued.version,
  })
  if (expectedAddress && output.address !== expectedAddress) {
    throw new ApiError(
      'wallet_mismatch',
      `Your account uses wallet ${shortAddress(expectedAddress)}. Switch to that wallet and try again.`,
      409,
    )
  }
  const googleToken = $googleToken.get()
  const result = await verifySiws({
    address: output.address,
    ...(googleToken ? { googleToken } : {}),
    nonce: issued.nonce as string,
    signature: Array.from(output.signature),
    signedMessage: Array.from(output.signedMessage),
  })
  await saveSession({ token: result.token, user: result.user })
  setWalletKind('seeker')
  return { isNew: result.isNew }
}

/** Signs Jupiter's base64 transaction in the Seeker wallet and returns it as base64 for /swap/execute. */
export async function seekerSignBase64Transaction(base64Transaction: string): Promise<string> {
  await configure()
  const bytes = getBase64Encoder().encode(base64Transaction)
  const [signed] = await SeekerConnect.signTransactions([new Uint8Array(bytes)])
  if (!signed) throw new SeekerConnectError('wallet-error', 'The wallet returned no signed transaction.')
  return getBase64Decoder().decode(signed)
}

/** Signs a message in the Seeker wallet; returns what the wallet gives back (the signature is its last 64 bytes). */
export async function seekerSignMessage(address: string, message: Uint8Array): Promise<Uint8Array> {
  await configure()
  const [signed] = await SeekerConnect.signMessages([address], [message])
  if (!signed) throw new SeekerConnectError('wallet-error', 'The wallet returned no signature.')
  return signed
}

/** Forgets the Seeker authorization (no wallet launch) and goes back to the normal wallet path. */
export async function disconnectSeeker() {
  try {
    if ($walletKind.get() === 'seeker') await SeekerConnect.disconnect()
  } catch {
    // already forgotten
  }
  setWalletKind('mwa')
}
