/**
 * A wallet's last 30 days from its CoinGecko trades (plan §04 #4 "ranked by real 30-day profit", §05 "71% win · 212
 * trades"). Profit is realized only: a sale counts against the average price of buys made inside the same 30 days, so
 * coins bought before the window never turn into invented profit.
 */
export const WSOL = 'So11111111111111111111111111111111111111112'
export const USDC = 'EPjFWdd5AufqSSqgM2qoq7KSn9LBtDf9sRsg1VHoQb2E'
export const USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'
/** What traders pay with; the other side of a trade is the token bought or sold. */
export const QUOTES = new Set([WSOL, USDC, USDT])
export const WINDOW_DAYS = 30

export interface WalletTradeRow {
  at: number
  fromToken: string
  toToken: string
  fromAmount: number
  toAmount: number
  volumeUsd: number
}

export interface Wallet30d {
  /** Realized profit in the window, USD. */
  pnlUsd: number
  /** Tokens with a realized result in the window, and how many of them made money. */
  closed: number
  wins: number
  /** Whole percent, or null with no closed token. */
  winPct: number | null
  /** Buys and sells in the window. */
  trades: number
}

export function wallet30d(rows: WalletTradeRow[], now: number): Wallet30d {
  const since = now - WINDOW_DAYS * 86_400_000
  const book = new Map<string, { qty: number; cost: number; realized: number; sold: boolean }>()
  const entry = (mint: string) => {
    let e = book.get(mint)
    if (!e) book.set(mint, (e = { cost: 0, qty: 0, realized: 0, sold: false }))
    return e
  }
  let trades = 0
  for (const t of [...rows].sort((a, b) => a.at - b.at)) {
    if (t.at < since || !(t.volumeUsd > 0)) continue
    const buy = !QUOTES.has(t.toToken) ? t.toToken : null
    const sell = !QUOTES.has(t.fromToken) ? t.fromToken : null
    if (!buy && !sell) continue
    trades += 1
    if (sell) {
      const e = entry(sell)
      const qty = Math.min(t.fromAmount, e.qty)
      if (qty > 0) {
        const avg = e.cost / e.qty
        const proceeds = t.volumeUsd * (qty / t.fromAmount)
        e.realized += proceeds - avg * qty
        e.cost -= avg * qty
        e.qty -= qty
        e.sold = true
      }
    }
    if (buy && t.toAmount > 0) {
      const e = entry(buy)
      e.qty += t.toAmount
      e.cost += t.volumeUsd
    }
  }
  let pnlUsd = 0
  let closed = 0
  let wins = 0
  for (const e of book.values()) {
    if (!e.sold) continue
    closed += 1
    pnlUsd += e.realized
    if (e.realized > 0) wins += 1
  }
  return { closed, pnlUsd, trades, winPct: closed ? Math.round((wins / closed) * 100) : null, wins }
}
