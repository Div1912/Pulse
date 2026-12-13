import { describe, expect, it } from 'vitest'

import { wallet30d, WSOL, USDC } from './wallet-30d'

const NOW = Date.parse('2026-12-13T12:00:00Z')
const day = 86_400_000
const t = (daysAgo: number, from: string, to: string, fromAmount: number, toAmount: number, volumeUsd: number) => ({
  at: NOW - daysAgo * day,
  fromAmount,
  fromToken: from,
  toAmount,
  toToken: to,
  volumeUsd,
})

describe('wallet 30-day profit', () => {
  it('realizes profit against the average buy price inside the window', () => {
    const r = wallet30d(
      [
        t(10, WSOL, 'KITE', 1, 1000, 200), // buy 1000 KITE for $200
        t(9, WSOL, 'KITE', 1, 1000, 400), // buy 1000 more for $400 → avg $0.30
        t(5, 'KITE', USDC, 1000, 500, 500), // sell 1000 for $500 → +$200
        t(4, USDC, 'ZAP', 100, 50, 100),
        t(3, 'ZAP', WSOL, 50, 0.3, 60), // −$40
      ],
      NOW,
    )
    expect(Math.round(r.pnlUsd)).toBe(160)
    expect(r).toMatchObject({ closed: 2, trades: 5, winPct: 50, wins: 1 })
  })

  it('ignores trades older than 30 days and sells of coins bought before the window', () => {
    const r = wallet30d([t(40, WSOL, 'OLD', 1, 100, 50), t(2, 'OLD', WSOL, 100, 2, 400)], NOW)
    expect(r).toMatchObject({ closed: 0, pnlUsd: 0, trades: 1, winPct: null })
  })

  it('caps a sale at what was bought in the window', () => {
    const r = wallet30d([t(6, USDC, 'A', 100, 100, 100), t(1, 'A', USDC, 200, 400, 400)], NOW)
    // Half the sale is covered by window buys: $200 proceeds − $100 cost.
    expect(Math.round(r.pnlUsd)).toBe(100)
  })
})
