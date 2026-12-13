import { describe, expect, it } from 'vitest'

import { applyBuy, applySell, newBook, PRACTICE_START_USD, sellTokens, valueBook } from './practice'

const A = 'MintA'

describe('practice book', () => {
  it('starts with practice cash and nothing held', () => {
    const b = newBook(1)
    expect(b.cashUsd).toBe(PRACTICE_START_USD)
    expect(b.lots).toEqual([])
  })

  it('buys reduce cash and add to the position', () => {
    let b = newBook(1)
    b = applyBuy(b, { at: 2, mint: A, symbol: 'A', tokens: 100, usd: 50 })!
    b = applyBuy(b, { at: 3, mint: A, symbol: 'A', tokens: 50, usd: 50 })!
    expect(b.cashUsd).toBe(900)
    expect(b.lots).toEqual([{ costUsd: 100, mint: A, symbol: 'A', tokens: 150 }])
    expect(b.trades.map((t) => t.side)).toEqual(['buy', 'buy'])
  })

  it('refuses a buy larger than the cash', () => {
    expect(applyBuy(newBook(1), { at: 2, mint: A, symbol: 'A', tokens: 1, usd: 1001 })).toBeNull()
  })

  it('sells shrink cost in the same share and add cash', () => {
    let b = applyBuy(newBook(1), { at: 2, mint: A, symbol: 'A', tokens: 100, usd: 100 })!
    expect(sellTokens(b, A, 25)).toBe(25)
    b = applySell(b, { at: 3, mint: A, symbol: 'A', tokens: 25, usd: 40 })!
    expect(b.cashUsd).toBe(940)
    expect(b.lots[0]).toMatchObject({ costUsd: 75, tokens: 75 })
  })

  it('selling everything closes the position', () => {
    let b = applyBuy(newBook(1), { at: 2, mint: A, symbol: 'A', tokens: 100, usd: 100 })!
    b = applySell(b, { at: 3, mint: A, symbol: 'A', tokens: sellTokens(b, A, 100), usd: 80 })!
    expect(b.lots).toEqual([])
    expect(b.cashUsd).toBe(980)
  })

  it('refuses selling a token it does not hold', () => {
    expect(applySell(newBook(1), { at: 2, mint: A, symbol: 'A', tokens: 1, usd: 1 })).toBeNull()
    expect(sellTokens(newBook(1), A, 50)).toBe(0)
  })

  it('values positions at market prices', () => {
    const b = applyBuy(newBook(1), { at: 2, mint: A, symbol: 'A', tokens: 100, usd: 100 })!
    const v = valueBook(b, { [A]: 1.5 })
    expect(v.positions[0]).toMatchObject({ pnlPct: 50, pnlUsd: 50, valueUsd: 150 })
    expect(v.totalUsd).toBe(1050)
    expect(v.pnlUsd).toBe(50)
  })

  it('shows no total when a price is missing instead of guessing', () => {
    const b = applyBuy(newBook(1), { at: 2, mint: A, symbol: 'A', tokens: 100, usd: 100 })!
    const v = valueBook(b, {})
    expect(v.positions[0]?.valueUsd).toBeNull()
    expect(v.totalUsd).toBeNull()
  })
})
