import { getBase64Encoder } from '@solana/kit'

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

/**
 * The wallet library hands sign-in results back as the UTF-8 bytes of the wallet's base64 text instead of the raw
 * bytes. Turn those back into the real bytes before sending them to the server. Real raw bytes pass through.
 */
export function walletBytes(value: Uint8Array): number[] {
  const text = new TextDecoder().decode(value)
  if (text.length > 0 && text.length % 4 === 0 && BASE64.test(text)) {
    return Array.from(getBase64Encoder().encode(text))
  }
  return Array.from(value)
}
