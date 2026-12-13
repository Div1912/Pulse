const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

/** Base58 → bytes (Solana addresses are 32 bytes). Returns null for invalid input. */
export function decodeBase58(value: string): Uint8Array | null {
  let num = 0n
  for (const char of value) {
    const index = ALPHABET.indexOf(char)
    if (index === -1) return null
    num = num * 58n + BigInt(index)
  }
  const bytes: number[] = []
  while (num > 0n) {
    bytes.unshift(Number(num & 0xffn))
    num >>= 8n
  }
  for (const char of value) {
    if (char !== '1') break
    bytes.unshift(0)
  }
  return Uint8Array.from(bytes)
}
