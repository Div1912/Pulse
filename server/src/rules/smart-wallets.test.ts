import { describe, expect, it } from 'vitest'

import { countHolders, rankBy30d, rankWallets, type TokenTraders } from './smart-wallets'

const t = (mint: string, rows: [string, number | null, string | null][]): TokenTraders => ({
  mint,
  traders: rows.map(([address, realizedPnlUsd, balance]) => ({ address, balance, label: null, realizedPnlUsd })),
})

describe('rankWallets', () => {
  const tokens = [
    t('A', [
      ['w1', 1000, '5'],
      ['w2', 500, '0'],
      ['w3', -200, '1'],
    ]),
    t('B', [
      ['w1', -100, '0'],
      ['w2', 900, '3'],
      ['w3', 50, '0'],
    ]),
  ]

  it('adds realized profit per wallet and sorts high to low', () => {
    const ranked = rankWallets(tokens)
    expect(ranked.map((w) => [w.address, w.realizedPnlUsd])).toEqual([
      ['w2', 1400],
      ['w1', 900],
    ])
  })

  it('drops wallets with a net loss (w3 = -150)', () => {
    expect(rankWallets(tokens).some((w) => w.address === 'w3')).toBe(false)
  })

  it('counts tokens traded and tokens in profit', () => {
    const w1 = rankWallets(tokens).find((w) => w.address === 'w1')
    expect(w1).toMatchObject({ tokensInProfit: 1, tokensTraded: 2 })
  })

  it('ignores traders with no profit figure and respects the limit', () => {
    expect(
      rankWallets([
        t('A', [
          ['x', null, null],
          ['y', 10, null],
        ]),
      ]).map((w) => w.address),
    ).toEqual(['y'])
    expect(rankWallets(tokens, 1)).toHaveLength(1)
  })
})

describe('countHolders', () => {
  it('counts only ranked wallets that still hold the token', () => {
    const tokens = [
      t('A', [
        ['w1', 1, '5'],
        ['w2', 1, '0'],
        ['w9', 1, '8'],
      ]),
      t('B', [['w2', 1, '3']]),
    ]
    const ranked = rankWallets(tokens)
    const counts = countHolders(
      tokens,
      ranked.filter((w) => w.address !== 'w9'),
    )
    expect(counts.get('A')).toBe(1)
    expect(counts.get('B')).toBe(1)
    expect(counts.has('C')).toBe(false)
  })
})

describe('rankBy30d', () => {
  const w = (address: string, pnl30dUsd: number | null) => ({
    address,
    label: null,
    pnl30dUsd,
    realizedPnlUsd: 1,
    tokensInProfit: 1,
    tokensTraded: 1,
    trades30d: null,
    winPct: null,
  })
  it('ranks by 30-day profit and drops wallets in loss or without data', () => {
    expect(rankBy30d([w('a', 10), w('b', 500), w('c', -5), w('d', null)]).map((x) => x.address)).toEqual(['b', 'a'])
  })
  it('keeps the top-traders order when no 30-day data could be read', () => {
    expect(rankBy30d([w('a', null), w('b', null)]).map((x) => x.address)).toEqual(['a', 'b'])
  })
})
