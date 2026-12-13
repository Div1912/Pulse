// All display formatting lives here (CLAUDE.md §5). Never parseFloat a token amount.

export function shortAddress(address: string, head = 4, tail = 4) {
  if (address.length <= head + tail + 1) return address
  return `${address.slice(0, head)}…${address.slice(-tail)}`
}

export type Currency = 'INR' | 'USD'

export const currencySymbol: Record<Currency, string> = { INR: '₹', USD: '$' }

/** USD price from a CoinGecko string: 3 significant digits for small prices, no exponent notation. */
export function formatUsdPrice(price: string | null) {
  if (price === null) return '—'
  const n = Number(price)
  if (!Number.isFinite(n)) return '—'
  if (n === 0) return '$0'
  if (n >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
  const digits = Math.min(12, 2 - Math.floor(Math.log10(n)))
  return `$${n.toFixed(digits).replace(/0+$/, '')}`
}

/** "+38%" / "−6%" (true minus sign). One decimal under 10%. */
export function formatChange(pct: number | null) {
  if (pct === null) return '—'
  const abs = Math.abs(pct)
  const body = abs >= 10 ? Math.round(abs).toString() : abs.toFixed(1)
  if (Number(body) === 0) return '0%'
  return `${pct > 0 ? '+' : '−'}${body}%`
}

/** "$1.2M" / "$45k" / "$830" for liquidity and volume. */
export function formatCompactUsd(n: number | null) {
  if (n === null) return '—'
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(1)}B`
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `$${Math.round(n / 1_000)}k`
  return `$${Math.round(n)}`
}

/** Display-only token amount from the exact decimal string (no float maths): grouped integer, trimmed fraction. */
export function formatTokenAmount(balance: string) {
  const [whole = '0', fraction = ''] = balance.split('.')
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const digits = whole === '0' ? 6 : whole.length >= 4 ? 2 : 4
  const trimmed = fraction.slice(0, digits).replace(/0+$/, '')
  return trimmed ? `${grouped}.${trimmed}` : grouped
}

/** "$1,234.56" for balances and PnL; sign handled by the caller. */
export function formatUsd(n: number) {
  return `$${Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`
}

/** "just now", "3 min ago", "2 h ago", "4 d ago". */
export function timeAgo(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  return `${Math.floor(hours / 24)} d ago`
}

/** "₹1,23,456" (Indian grouping). Two decimals under ₹100, none above. */
export function formatInr(n: number) {
  const abs = Math.abs(n)
  return `₹${abs.toLocaleString('en-IN', abs < 100 ? { maximumFractionDigits: 2, minimumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`
}

/** Shows a USD amount in the chosen currency. Without a rate it stays in dollars rather than guess one. */
export function formatMoney(usd: number, currency: Currency, inrPerUsd: number | null) {
  return currency === 'INR' && inrPerUsd !== null ? formatInr(usd * inrPerUsd) : formatUsd(usd)
}
