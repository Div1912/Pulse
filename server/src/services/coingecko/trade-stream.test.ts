import { describe, expect, it } from 'vitest'

import { parseTrade, setTradePoolsMessage, subscribeTradeMessage } from './trade-stream'

describe('CoinGecko trade stream', () => {
  it('subscribes to OnchainTrade and sets Solana pools', () => {
    expect(JSON.parse(subscribeTradeMessage())).toEqual({
      command: 'subscribe',
      identifier: '{"channel":"OnchainTrade"}',
    })
    const msg = JSON.parse(setTradePoolsMessage(['P1'])) as { data: string }
    expect(JSON.parse(msg.data)).toEqual({ action: 'set_pools', 'network_id:pool_addresses': ['solana:P1'] })
  })

  it('reads a G2 trade and ignores the rest', () => {
    const raw = JSON.stringify({
      c: 'G2',
      n: 'solana',
      pa: 'P1',
      pu: 0.04,
      t: 1780840630123,
      tx: 'H',
      txf: 'W',
      ty: 's',
      vo: 25000,
    })
    expect(parseTrade(raw)).toEqual({
      at: 1780840630123,
      kind: 'sell',
      pool: 'P1',
      priceUsd: 0.04,
      tx: 'H',
      volumeUsd: 25000,
      wallet: 'W',
    })
    expect(parseTrade(JSON.stringify({ message: JSON.parse(raw) }))?.kind).toBe('sell')
    expect(parseTrade(JSON.stringify({ ...JSON.parse(raw), vo: null }))).toBeNull()
    expect(parseTrade(JSON.stringify({ ...JSON.parse(raw), c: 'G1' }))).toBeNull()
    expect(parseTrade('{"type":"ping"}')).toBeNull()
  })
})
