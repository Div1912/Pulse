import { describe, expect, it } from 'vitest'

import { feedContext, volumeUpText, whaleText, WSOL } from './feed-context'

const NOW = Date.parse('2026-12-13T12:00:00Z')
const trade = (over: Record<string, unknown>) => ({
  attributes: {
    block_timestamp: '2026-12-13T11:40:00Z',
    from_token_address: WSOL,
    kind: 'buy' as const,
    price_from_in_usd: '200',
    price_to_in_usd: '0.04',
    to_token_address: 'MINT',
    tx_from_address: 'W',
    tx_hash: 'h',
    volume_in_usd: '8000',
    ...over,
  },
})

const base = {
  buysH1: 120,
  label: 'safe' as const,
  mint: 'MINT',
  now: NOW,
  reason: null,
  sellsH1: 80,
  smartHolders: 0,
  trades: null,
  volumeH1: 1000,
  volumeH24: 24000,
}

describe('feed card line', () => {
  it('shows a whale buy in SOL, or in dollars when not paid in SOL', () => {
    expect(whaleText([trade({})], 'MINT', NOW)).toBe('Whale bought 40 SOL')
    expect(whaleText([trade({ from_token_address: 'USDC', volume_in_usd: '12400' })], 'MINT', NOW)).toBe(
      'Whale bought $12.4k',
    )
    expect(whaleText([trade({ volume_in_usd: '900' })], 'MINT', NOW)).toBeNull()
    expect(whaleText([trade({ block_timestamp: '2026-12-13T10:00:00Z' })], 'MINT', NOW)).toBeNull()
    expect(whaleText([trade({ to_token_address: WSOL })], 'MINT', NOW)).toBeNull()
  })

  it('shows volume up against the 24 h hourly average', () => {
    expect(volumeUpText(4000, 24000)).toBe('Volume up 4x')
    expect(volumeUpText(1500, 24000)).toBeNull()
    expect(volumeUpText(null, 24000)).toBeNull()
  })

  it('picks the strongest signal for Safe and the reason otherwise', () => {
    expect(feedContext({ ...base, smartHolders: 3, trades: [trade({})] })).toBe('3 smart wallets in')
    expect(feedContext({ ...base, trades: [trade({})] })).toBe('Whale bought 40 SOL')
    expect(feedContext({ ...base, volumeH1: 4000 })).toBe('Volume up 4x')
    expect(feedContext(base)).toBe('120 buys · 80 sells in 1 h')
    expect(feedContext({ ...base, label: 'risky', reason: 'Top 10 hold 58%' })).toBe('Top 10 hold 58%')
  })
})
