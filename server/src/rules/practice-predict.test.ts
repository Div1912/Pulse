import { describe, expect, it } from 'vitest'

import { newBook } from './practice'
import { buyPrediction, sellPrediction, settlePredictions, type MarketOutcome } from './practice-predict'

const base = { eventId: 'E', eventTitle: 'India vs Australia', marketId: 'M', marketTitle: 'India to win', openedAt: 1 }

describe('practice predictions', () => {
  it('buys contracts at the live price and spends practice cash', () => {
    const r = buyPrediction(newBook(0), { ...base, amountUsd: 10, id: 'p1', price: 0.64, side: 'yes' })
    if (!r.ok) throw new Error(r.message)
    expect(r.position.contracts).toBeCloseTo(15.625, 5)
    expect(r.book.cashUsd).toBe(990)
  })

  it('refuses small orders, missing prices and too little cash', () => {
    expect(buyPrediction(newBook(0), { ...base, amountUsd: 4, id: 'x', price: 0.5, side: 'yes' }).ok).toBe(false)
    expect(buyPrediction(newBook(0), { ...base, amountUsd: 10, id: 'x', price: null, side: 'yes' }).ok).toBe(false)
    expect(buyPrediction(newBook(0), { ...base, amountUsd: 10, id: 'x', price: 1, side: 'yes' }).ok).toBe(false)
    expect(buyPrediction(newBook(0), { ...base, amountUsd: 5000, id: 'x', price: 0.5, side: 'yes' }).ok).toBe(false)
  })

  it('cashes out early at the sell price', () => {
    const r = buyPrediction(newBook(0), { ...base, amountUsd: 10, id: 'p1', price: 0.5, side: 'yes' })
    if (!r.ok) throw new Error()
    const s = sellPrediction(r.book, 'p1', 0.8, 2)
    if (!s.ok) throw new Error()
    expect(s.book.cashUsd).toBeCloseTo(1006, 6)
    expect(s.book.predictions).toHaveLength(0)
    expect(s.book.predictionCloses?.[0]).toMatchObject({ proceedsUsd: 16, reason: 'sold' })
    expect(sellPrediction(s.book, 'p1', 0.8, 3).ok).toBe(false)
  })

  it('settles: right pays $1 a contract, wrong pays nothing, cancelled refunds', () => {
    let book = newBook(0)
    for (const [id, marketId, side] of [
      ['a', 'M1', 'yes'],
      ['b', 'M1', 'no'],
      ['c', 'M2', 'yes'],
      ['d', 'M3', 'yes'],
    ] as const) {
      const r = buyPrediction(book, { ...base, amountUsd: 10, id, marketId, price: 0.5, side })
      if (!r.ok) throw new Error()
      book = r.book
    }
    const outcomes = new Map<string, MarketOutcome>([
      ['M1', { result: 'yes', status: 'closed' }],
      ['M2', { result: null, status: 'cancelled' }],
      ['M3', { result: null, status: 'closed' }],
    ])
    const settled = settlePredictions(book, outcomes, 5)
    expect(settled.predictions?.map((p) => p.id)).toEqual(['d'])
    expect(settled.cashUsd).toBeCloseTo(960 + 20 + 0 + 10, 6)
    expect(settled.predictionCloses?.map((c) => c.reason)).toEqual(['won', 'lost', 'refunded'])
  })
})
