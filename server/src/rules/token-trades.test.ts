import { describe, expect, it } from 'vitest'

import { mapTokenTrades } from './token-trades'

describe('mapTokenTrades (R3)', () => {
  it('maps buys/sells, marks smart wallets, and sorts newest first', () => {
    const smart = new Set(['SmartWallet1111111111111111111111111111111'])
    const rows = mapTokenTrades(
      [
        {
          attributes: {
            block_timestamp: '2026-12-15T10:00:00.000Z',
            from_token_address: 'USDC',
            kind: 'buy',
            price_from_in_usd: '1',
            price_to_in_usd: '182.5',
            to_token_address: 'SOL',
            tx_from_address: 'SmartWallet1111111111111111111111111111111',
            tx_hash: 'sig-old',
            volume_in_usd: '4500.25',
          },
        },
        {
          attributes: {
            block_timestamp: '2026-12-15T10:05:00.000Z',
            from_token_address: 'SOL',
            kind: 'sell',
            price_from_in_usd: '183.1',
            price_to_in_usd: '1',
            to_token_address: 'USDC',
            tx_from_address: 'RetailWallet111111111111111111111111111111',
            tx_hash: 'sig-new',
            volume_in_usd: '250',
          },
        },
      ],
      smart,
    )
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({ priceUsd: 183.1, side: 'sell', smart: false, txHash: 'sig-new', volumeUsd: 250 })
    expect(rows[1]).toMatchObject({ priceUsd: 182.5, side: 'buy', smart: true, txHash: 'sig-old', volumeUsd: 4500.25 })
  })
})
