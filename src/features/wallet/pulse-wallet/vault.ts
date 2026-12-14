import * as SecureStore from 'expo-secure-store'

import { addressOf, secretFromMnemonic } from '@/features/wallet/pulse-wallet/derive'
import { kv } from '@/shared/storage'

/**
 * The wallet made inside Pulse keeps its recovery phrase in the phone's secure storage (Android Keystore), on this
 * device only. The server never sees it. Signing out does NOT delete it: the wallet is the person's money, so it only
 * goes when they remove it on purpose.
 */
const PHRASE_KEY = 'pulse.wallet.phrase'
const ADDRESS_KEY = 'pulse.wallet.address'
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }

let cached: Uint8Array | null = null

/** The address of the wallet on this phone, or null when there is none. */
export const vaultAddress = (): string | null => kv.getString(ADDRESS_KEY) ?? null

/** Stores a recovery phrase on this phone and returns its address. Writes the phrase first, so a failure leaves nothing half-saved. */
export async function saveToVault(mnemonic: string): Promise<string> {
  const secret = await secretFromMnemonic(mnemonic)
  const address = addressOf(secret)
  await SecureStore.setItemAsync(PHRASE_KEY, mnemonic, OPTIONS)
  kv.set(ADDRESS_KEY, address)
  cached = secret
  return address
}

/** The private key (derived once, then kept in memory for this app run). */
export async function getPulseSecret(): Promise<Uint8Array> {
  if (cached) return cached
  const phrase = await SecureStore.getItemAsync(PHRASE_KEY, OPTIONS)
  if (!phrase) throw new Error('The Pulse wallet is not on this phone. Restore it from your Google backup.')
  cached = await secretFromMnemonic(phrase)
  return cached
}

/** The 12 words, for "show my recovery phrase". */
export const readPhrase = () => SecureStore.getItemAsync(PHRASE_KEY, OPTIONS)

/** Removes the wallet from this phone. Only for an explicit "remove wallet" action. */
export async function removeFromVault() {
  cached = null
  kv.remove(ADDRESS_KEY)
  await SecureStore.deleteItemAsync(PHRASE_KEY, OPTIONS)
}
