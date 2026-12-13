/**
 * Reads what a QR code says. Supports Solana Pay transfer requests
 * (`solana:<address>?amount=&spl-token=&reference=&label=&message=&memo=`), a plain wallet address, and a Pulse ID
 * (`zack@pulse` or `pulse:zack`). Transaction requests (`solana:https://…`) are not supported yet.
 */
export type PayLink =
  | {
      kind: 'transfer'
      to: string
      amount: string | null
      mint: string | null
      references: string[]
      label: string | null
      message: string | null
      memo: string | null
    }
  | { kind: 'unsupported'; reason: string }

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
const HANDLE = /^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$/
const AMOUNT = /^\d+(\.\d+)?$/

function decode(v: string): string {
  try {
    return decodeURIComponent(v.replace(/\+/g, ' '))
  } catch {
    return v
  }
}

const plain = (to: string): PayLink => ({
  amount: null,
  kind: 'transfer',
  label: null,
  memo: null,
  message: null,
  mint: null,
  references: [],
  to,
})

export function parsePayLink(raw: string): PayLink | null {
  const text = raw.trim()
  if (BASE58.test(text)) return plain(text)
  const lower = text.toLowerCase()
  const pulseName = lower.startsWith('pulse:') ? lower.slice(6) : lower.endsWith('@pulse') ? lower.slice(0, -6) : null
  if (pulseName !== null) return HANDLE.test(pulseName) ? plain(`${pulseName}@pulse`) : null
  if (!lower.startsWith('solana:')) return null

  const body = text.slice('solana:'.length)
  if (/^https?(%3A|:)/i.test(body)) {
    return {
      kind: 'unsupported',
      reason: 'This QR asks your wallet to sign a merchant’s own transaction. Pulse can’t pay those yet.',
    }
  }
  const [recipient = '', query = ''] = body.split('?')
  if (!BASE58.test(recipient)) return null

  const params: [string, string][] = query
    .split('&')
    .filter(Boolean)
    .map((pair) => {
      const i = pair.indexOf('=')
      return i < 0 ? [decode(pair), ''] : [decode(pair.slice(0, i)), decode(pair.slice(i + 1))]
    })
  const one = (key: string) => params.find(([k]) => k === key)?.[1] ?? null

  const amount = one('amount')
  if (amount !== null && !AMOUNT.test(amount)) return null
  const mint = one('spl-token')
  if (mint !== null && !BASE58.test(mint)) return null
  const references = params.filter(([k]) => k === 'reference').map(([, v]) => v)
  if (references.some((r) => !BASE58.test(r))) return null

  return {
    amount: amount !== null && Number(amount) > 0 ? amount : null,
    kind: 'transfer',
    label: one('label'),
    memo: one('memo'),
    message: one('message'),
    mint,
    references,
    to: recipient,
  }
}

/** The link a "Receive" QR shows: a Solana Pay request to this wallet, with an optional amount. */
export function receiveLink(
  wallet: string,
  opts: { amount?: string; label?: string; mint?: string | null } = {},
): string {
  const q: string[] = []
  if (opts.amount && AMOUNT.test(opts.amount) && Number(opts.amount) > 0) q.push(`amount=${opts.amount}`)
  if (opts.mint) q.push(`spl-token=${opts.mint}`)
  if (opts.label) q.push(`label=${encodeURIComponent(opts.label)}`)
  return `solana:${wallet}${q.length ? `?${q.join('&')}` : ''}`
}
