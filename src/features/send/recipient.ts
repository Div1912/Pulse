const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const HANDLE = /^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/

/** Strip invisible copy/paste chars and whitespace around `@pulse` (handles Android keyboard auto-spaces). */
function cleanHandleInput(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .toLowerCase()
    .replace(/^pulse:/, '')
    .replace(/^@/, '')
    .replace(/\s*@\s*(?:p(?:u(?:l(?:s(?:e)?)?)?)?)?\.?$/, '')
    .trim()
}

/** What the person typed in "To": a wallet address, a Pulse username, or not enough yet. */
export function recipientKind(
  input: string,
): { kind: 'address'; value: string } | { kind: 'handle'; value: string } | null {
  const text = input.replace(/[\u200B-\u200D\uFEFF]/g, '').trim()
  if (BASE58.test(text)) return { kind: 'address', value: text }
  const cleaned = cleanHandleInput(text)
  if (HANDLE.test(cleaned)) return { kind: 'handle', value: cleaned }
  return null
}

/** Prefix suitable for live `@pulse` username suggestions while typing (returns null for wallet addresses). */
export function handleSearchQuery(input: string): string | null {
  const text = input.replace(/[\u200B-\u200D\uFEFF]/g, '').trim()
  if (!text || BASE58.test(text)) return null
  const cleaned = cleanHandleInput(text)
  if (cleaned.length < 2 || cleaned.length > 20 || !/^[a-z0-9._]+$/.test(cleaned)) return null
  return cleaned
}
