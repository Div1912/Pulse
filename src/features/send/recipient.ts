const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const HANDLE = /^@?[a-z0-9][a-z0-9._]{1,18}[a-z0-9](@pulse)?$/

/** What the person typed in "To": a wallet address, a Pulse username, or not enough yet. */
export function recipientKind(
  input: string,
): { kind: 'address'; value: string } | { kind: 'handle'; value: string } | null {
  const text = input.trim()
  if (BASE58.test(text)) return { kind: 'address', value: text }
  const lower = text.toLowerCase()
  if (HANDLE.test(lower)) return { kind: 'handle', value: lower.replace(/^@/, '').replace(/@pulse$/, '') }
  return null
}
