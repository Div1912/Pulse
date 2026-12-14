import type { PracticeBook } from './practice'

/** Practice YES/NO on global events: live prices, practice money. Trading fees are not modelled. */
export const MIN_PREDICT_USD = 5
const MAX_CLOSES = 50

export type PredictSide = 'yes' | 'no'

export interface PracticePrediction {
  id: string
  eventId: string
  marketId: string
  eventTitle: string
  marketTitle: string
  side: PredictSide
  /** Number of $1 contracts held. */
  contracts: number
  costUsd: number
  openedAt: number
}

export interface PracticePredictionClose {
  id: string
  eventTitle: string
  marketTitle: string
  side: PredictSide
  costUsd: number
  proceedsUsd: number
  reason: 'sold' | 'won' | 'lost' | 'refunded'
  at: number
}

/** A usable contract price: strictly between 0 and 1 dollar. */
export const tradablePrice = (p: number | null): p is number => p !== null && p >= 0.01 && p <= 0.99

export type BuyCheck =
  { ok: true; book: PracticeBook; position: PracticePrediction } | { ok: false; code: string; message: string }

export function buyPrediction(
  book: PracticeBook,
  input: Omit<PracticePrediction, 'contracts' | 'costUsd'> & { amountUsd: number; price: number | null },
): BuyCheck {
  const amount = Math.floor(input.amountUsd * 100) / 100
  if (!(amount >= MIN_PREDICT_USD)) {
    return { code: 'too_small', message: `The smallest order is $${MIN_PREDICT_USD}.`, ok: false }
  }
  if (!tradablePrice(input.price)) {
    return { code: 'no_price', message: 'There is no price for that side right now.', ok: false }
  }
  if (amount > book.cashUsd + 1e-9) {
    return { code: 'low_cash', message: `You have $${book.cashUsd.toFixed(2)} of practice cash.`, ok: false }
  }
  const position: PracticePrediction = {
    contracts: Math.floor((amount / input.price) * 1e6) / 1e6,
    costUsd: amount,
    eventId: input.eventId,
    eventTitle: input.eventTitle,
    id: input.id,
    marketId: input.marketId,
    marketTitle: input.marketTitle,
    openedAt: input.openedAt,
    side: input.side,
  }
  return {
    book: { ...book, cashUsd: book.cashUsd - amount, predictions: [...(book.predictions ?? []), position] },
    ok: true,
    position,
  }
}

const close = (
  book: PracticeBook,
  p: PracticePrediction,
  proceedsUsd: number,
  reason: PracticePredictionClose['reason'],
  at: number,
): PracticeBook => ({
  ...book,
  cashUsd: book.cashUsd + proceedsUsd,
  predictionCloses: [
    ...(book.predictionCloses ?? []),
    {
      at,
      costUsd: p.costUsd,
      eventTitle: p.eventTitle,
      id: p.id,
      marketTitle: p.marketTitle,
      proceedsUsd: Math.round(proceedsUsd * 100) / 100,
      reason,
      side: p.side,
    },
  ].slice(-MAX_CLOSES),
  predictions: (book.predictions ?? []).filter((x) => x.id !== p.id),
})

/** Early cash-out at the live sell price for the held side. */
export function sellPrediction(book: PracticeBook, id: string, sellPrice: number | null, at: number) {
  const p = (book.predictions ?? []).find((x) => x.id === id)
  if (!p) return { code: 'no_position', message: 'That practice position is already closed.', ok: false as const }
  if (sellPrice === null || !(sellPrice >= 0) || sellPrice > 1) {
    return { code: 'no_price', message: 'Nobody is buying that side right now. Try again soon.', ok: false as const }
  }
  return { book: close(book, p, p.contracts * sellPrice, 'sold', at), ok: true as const }
}

export type MarketOutcome = { result: PredictSide | null; status: 'open' | 'closed' | 'cancelled' }

/** Pays out settled markets: $1 per right contract, nothing for wrong ones, cost back if the market was cancelled. */
export function settlePredictions(book: PracticeBook, outcomes: Map<string, MarketOutcome>, at: number) {
  let next = book
  for (const p of book.predictions ?? []) {
    const o = outcomes.get(p.marketId)
    if (!o) continue
    if (o.status === 'cancelled') next = close(next, p, p.costUsd, 'refunded', at)
    else if (o.result !== null) {
      const won = o.result === p.side
      next = close(next, p, won ? p.contracts : 0, won ? 'won' : 'lost', at)
    }
  }
  return next
}
