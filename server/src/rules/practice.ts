/**
 * Practice mode: a paper-trading book. Fills use Jupiter's real mainnet quote and values use CoinGecko prices, so no
 * number is made up; only the money is not real. Practice trades never reach the real trade log or leaderboards.
 */
export const PRACTICE_START_USD = 1000
const MAX_TRADES = 200

export interface PracticeLot {
  mint: string
  symbol: string
  tokens: number
  /** What the open tokens cost, in USD. */
  costUsd: number
}

export interface PracticeFill {
  at: number
  mint: string
  symbol: string
  side: 'buy' | 'sell'
  tokens: number
  usd: number
}

export interface PracticeBook {
  cashUsd: number
  lots: PracticeLot[]
  trades: PracticeFill[]
  startedAt: number
  /** Practice perps (books saved before perps existed have none). */
  perps?: import('./perps').PracticePerp[]
  perpCloses?: import('./perps').PracticePerpClose[]
  /** Practice YES/NO positions on global events (books saved before predictions existed have none). */
  predictions?: import('./practice-predict').PracticePrediction[]
  predictionCloses?: import('./practice-predict').PracticePredictionClose[]
}

export const newBook = (now: number): PracticeBook => ({
  cashUsd: PRACTICE_START_USD,
  lots: [],
  startedAt: now,
  trades: [],
})

const keep = (trades: PracticeFill[]) => trades.slice(-MAX_TRADES)

/** Spend `usd` of practice cash on `tokens` of a token. Null when there is not enough cash. */
export function applyBuy(book: PracticeBook, fill: Omit<PracticeFill, 'side'>): PracticeBook | null {
  if (!(fill.usd > 0) || !(fill.tokens > 0) || fill.usd > book.cashUsd + 1e-9) return null
  const lots = book.lots.map((l) => ({ ...l }))
  const lot = lots.find((l) => l.mint === fill.mint)
  if (lot) {
    lot.tokens += fill.tokens
    lot.costUsd += fill.usd
  } else lots.push({ costUsd: fill.usd, mint: fill.mint, symbol: fill.symbol, tokens: fill.tokens })
  return {
    ...book,
    cashUsd: Math.max(0, book.cashUsd - fill.usd),
    lots,
    trades: keep([...book.trades, { ...fill, side: 'buy' }]),
  }
}

/** Tokens a sell of `percent` % would sell; 0 when the book holds none. */
export function sellTokens(book: PracticeBook, mint: string, percent: number): number {
  const lot = book.lots.find((l) => l.mint === mint)
  if (!lot || !(percent > 0)) return 0
  return percent >= 100 ? lot.tokens : (lot.tokens * percent) / 100
}

/** Sell `tokens` for `usd`. The cost of the open position shrinks in the same share. Null when the book holds too few. */
export function applySell(book: PracticeBook, fill: Omit<PracticeFill, 'side'>): PracticeBook | null {
  const lot = book.lots.find((l) => l.mint === fill.mint)
  if (!lot || !(fill.tokens > 0) || fill.tokens > lot.tokens * (1 + 1e-9) || !(fill.usd >= 0)) return null
  const share = Math.min(1, fill.tokens / lot.tokens)
  const lots = book.lots
    .map((l) =>
      l.mint === fill.mint ? { ...l, costUsd: l.costUsd * (1 - share), tokens: l.tokens * (1 - share) } : { ...l },
    )
    .filter((l) => l.mint !== fill.mint || share < 1)
  return { ...book, cashUsd: book.cashUsd + fill.usd, lots, trades: keep([...book.trades, { ...fill, side: 'sell' }]) }
}

export interface PracticePosition extends PracticeLot {
  priceUsd: number | null
  valueUsd: number | null
  pnlUsd: number | null
  pnlPct: number | null
}

/** Value the book at the given prices. A token with no price shows no value instead of a guess. */
export function valueBook(book: PracticeBook, prices: Record<string, number | null>) {
  const positions: PracticePosition[] = book.lots.map((l) => {
    const priceUsd = prices[l.mint] ?? null
    const valueUsd = priceUsd === null ? null : priceUsd * l.tokens
    const pnlUsd = valueUsd === null ? null : valueUsd - l.costUsd
    return {
      ...l,
      pnlPct: pnlUsd === null || l.costUsd <= 0 ? null : (pnlUsd / l.costUsd) * 100,
      pnlUsd,
      priceUsd,
      valueUsd,
    }
  })
  const priced = positions.every((p) => p.valueUsd !== null)
  const totalUsd = priced ? book.cashUsd + positions.reduce((s, p) => s + (p.valueUsd ?? 0), 0) : null
  return {
    cashUsd: book.cashUsd,
    pnlUsd: totalUsd === null ? null : totalUsd - PRACTICE_START_USD,
    positions,
    startUsd: PRACTICE_START_USD,
    totalUsd,
  }
}
