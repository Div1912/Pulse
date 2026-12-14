import { ed25519 } from '@noble/curves/ed25519.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha512 } from '@noble/hashes/sha2.js'
import { generateMnemonic, mnemonicToSeed, validateMnemonic } from '@scure/bip39'
import { wordlist } from '@scure/bip39/wordlists/english'
import { getAddressDecoder } from '@solana/kit'

/** Solana's standard path (the one Phantom and Solflare use), so the phrase also opens in those wallets. */
const PATH = [44, 501, 0, 0]
const HARDENED = 0x80000000

/** 12 random words. */
export const newMnemonic = () => generateMnemonic(wordlist, 128)

/** "  Word  WORD " → "word word". */
export const cleanMnemonic = (input: string) => input.trim().toLowerCase().split(/\s+/).join(' ')

export const isValidMnemonic = (input: string) => validateMnemonic(cleanMnemonic(input), wordlist)

const text = (s: string) => new TextEncoder().encode(s)

/** The 32-byte private key for a recovery phrase: BIP-39 seed, then SLIP-10 ed25519 along m/44'/501'/0'/0'. */
export async function secretFromMnemonic(mnemonic: string): Promise<Uint8Array> {
  const seed = await mnemonicToSeed(cleanMnemonic(mnemonic))
  let node = hmac(sha512, text('ed25519 seed'), seed)
  let key = node.slice(0, 32)
  let chain = node.slice(32)
  for (const index of PATH) {
    const data = new Uint8Array(37)
    data.set(key, 1)
    new DataView(data.buffer).setUint32(33, (index | HARDENED) >>> 0)
    node = hmac(sha512, chain, data)
    key = node.slice(0, 32)
    chain = node.slice(32)
  }
  return key
}

/** The wallet address (base58 public key) for a private key. */
export const addressOf = (secret: Uint8Array): string => getAddressDecoder().decode(ed25519.getPublicKey(secret))
