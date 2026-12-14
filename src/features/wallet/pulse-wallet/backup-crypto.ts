import { xchacha20poly1305 } from '@noble/ciphers/chacha.js'
import { scryptAsync } from '@noble/hashes/scrypt.js'
import { randomBytes } from '@noble/hashes/utils.js'
import { getBase64Decoder, getBase64Encoder } from '@solana/kit'

export const MIN_PASSPHRASE = 8

/** scrypt cost: strong enough to slow guessing, light enough to finish in a few seconds on a phone. */
const COST = { N: 2 ** 14, p: 1, r: 8 }
const AAD = new TextEncoder().encode('pulse-wallet-backup-v1')

const b64 = (bytes: Uint8Array) => getBase64Decoder().decode(bytes)
const unb64 = (text: string) => new Uint8Array(getBase64Encoder().encode(text))
const normalize = (passphrase: string) => new TextEncoder().encode(passphrase.normalize('NFKC'))

async function keyFor(passphrase: string, salt: Uint8Array, cost: typeof COST) {
  return scryptAsync(normalize(passphrase), salt, { ...cost, dkLen: 32 })
}

/** Encrypts a private key with the person's passphrase. The result is safe to store on a server: it is unreadable without it. */
export async function sealSecret(secret: Uint8Array, passphrase: string): Promise<string> {
  if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use at least ${MIN_PASSPHRASE} characters.`)
  const salt = randomBytes(16)
  const nonce = randomBytes(24)
  const key = await keyFor(passphrase, salt, COST)
  const ct = xchacha20poly1305(key, nonce, AAD).encrypt(secret)
  return JSON.stringify({ ct: b64(ct), kdf: 'scrypt', nonce: b64(nonce), salt: b64(salt), v: 1, ...COST })
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase does not open this backup.')
  }
}

/** Decrypts a backup made by `sealSecret`. Throws WrongPassphraseError for a wrong passphrase or a damaged backup. */
export async function openSecret(blob: string, passphrase: string): Promise<Uint8Array> {
  let parsed: { N: number; ct: string; nonce: string; p: number; r: number; salt: string; v: number }
  try {
    parsed = JSON.parse(blob)
  } catch {
    throw new WrongPassphraseError()
  }
  // Cost parameters come from the server's copy: refuse absurd values so a bad blob cannot hang the phone.
  const sane =
    parsed.v === 1 &&
    [parsed.N, parsed.r, parsed.p].every(Number.isInteger) &&
    parsed.N >= 2 ** 10 &&
    parsed.N <= 2 ** 17 &&
    parsed.r >= 1 &&
    parsed.r <= 16 &&
    parsed.p >= 1 &&
    parsed.p <= 4
  if (!sane) throw new WrongPassphraseError()
  try {
    const key = await keyFor(passphrase, unb64(parsed.salt), { N: parsed.N, p: parsed.p, r: parsed.r })
    return xchacha20poly1305(key, unb64(parsed.nonce), AAD).decrypt(unb64(parsed.ct))
  } catch {
    throw new WrongPassphraseError()
  }
}
