/** Rules for sending tokens. Pure, so they are easy to test. */

/** "1.5" with 6 decimals → 1500000n. Null for bad text, more decimals than the token has, or zero. */
export function toRaw(amount: string, decimals: number): bigint | null {
  const text = amount.trim()
  if (!/^\d+(\.\d+)?$/.test(text)) return null
  const [whole = '0', fraction = ''] = text.split('.')
  if (fraction.length > decimals) return null
  const raw =
    BigInt(whole) * 10n ** BigInt(decimals) + BigInt((fraction + '0'.repeat(decimals)).slice(0, decimals) || '0')
  return raw > 0n ? raw : null
}

/**
 * Address poisoning: scammers send dust from an address that starts and ends like one you use, hoping you copy it
 * from your history. Returns the earlier address `to` imitates, or null.
 */
export function lookAlikeOf(to: string, known: readonly string[]): string | null {
  for (const k of known) {
    if (k === to) continue
    if (k.slice(0, 4) === to.slice(0, 4) && k.slice(-4) === to.slice(-4)) return k
  }
  return null
}

/** Solana Pay references and memo, checked before they go into a transaction. */
export function cleanPayExtras(
  references: unknown,
  memo: unknown,
): { memo: string | null; references: string[] } | { error: string } {
  const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
  const refs = Array.isArray(references) ? references : []
  if (refs.length > 5 || refs.some((r) => typeof r !== 'string' || !BASE58.test(r))) {
    return { error: 'The payment request has a bad reference.' }
  }
  if (memo !== undefined && memo !== null && (typeof memo !== 'string' || memo.length > 200)) {
    return { error: 'The payment note is too long.' }
  }
  return { memo: typeof memo === 'string' && memo.trim() ? memo.trim() : null, references: refs as string[] }
}
