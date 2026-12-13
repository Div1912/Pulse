import { getBase64Encoder } from '@solana/kit'

/** Standard or URL-safe base64, with or without `=` padding. A length of 1 mod 4 is never valid base64. */
const BASE64 = /^[A-Za-z0-9+/_-]+={0,2}$/

/**
 * The wallet library hands sign-in results back as the UTF-8 bytes of the wallet's base64 text instead of the raw
 * bytes. Turn those back into the real bytes before sending them to the server. Real raw bytes pass through.
 * Some wallets leave off the `=` padding or use the URL-safe alphabet, so both are accepted.
 */
export function walletBytes(value: Uint8Array): number[] {
  const text = new TextDecoder().decode(value)
  if (text.length > 0 && text.length % 4 !== 1 && BASE64.test(text)) {
    const padded = text.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/')
    return Array.from(getBase64Encoder().encode(padded.padEnd(Math.ceil(padded.length / 4) * 4, '=')))
  }
  return Array.from(value)
}
