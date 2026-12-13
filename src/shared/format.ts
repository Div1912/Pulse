// All display formatting lives here (CLAUDE.md §5). Never parseFloat a token amount.

export function shortAddress(address: string, head = 4, tail = 4) {
  if (address.length <= head + tail + 1) return address
  return `${address.slice(0, head)}…${address.slice(-tail)}`
}

export type Currency = 'INR' | 'USD'

export const currencySymbol: Record<Currency, string> = { INR: '₹', USD: '$' }
