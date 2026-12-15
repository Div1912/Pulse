import type { HistoryItem } from '../api-types'

/** RFC-4180 CSV cell escaping with spreadsheet formula-injection neutralization (H2). */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return ''
  let s = String(raw)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`
  return s
}

/** Builds a clean CSV ledger export (`date,side,token,qty,price,fee,tx`) from HistoryItem rows. */
export function buildHistoryCsv(items: readonly HistoryItem[]): string {
  const header = ['date', 'side', 'token', 'qty', 'price', 'fee', 'tx'].join(',')
  const rows = items.map((item) => {
    const date = new Date(item.at).toISOString()
    const side = item.kind
    const token = item.title
    const qty = item.tokenAmount ?? ''
    const price = item.usd !== null && Number.isFinite(item.usd) ? item.usd.toFixed(2) : ''
    const fee =
      item.feeSol !== null && item.feeSol !== undefined && Number.isFinite(item.feeSol)
        ? `${item.feeSol.toFixed(6)} SOL`
        : ''
    const tx = item.signature ?? ''
    return [date, side, token, qty, price, fee, tx].map(escapeCsvCell).join(',')
  })
  return [header, ...rows].join('\n')
}
