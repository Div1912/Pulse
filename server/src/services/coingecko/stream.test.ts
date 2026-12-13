import { describe, expect, it } from 'vitest'

import { parseTick, setTokensMessage, subscribeMessage } from './stream'

describe('CoinGecko token stream messages', () => {
  it('subscribes to OnchainSimpleTokenPrice and sets Solana tokens', () => {
    expect(JSON.parse(subscribeMessage())).toEqual({
      command: 'subscribe',
      identifier: '{"channel":"OnchainSimpleTokenPrice"}',
    })
    const msg = JSON.parse(setTokensMessage(['MINT1', 'MINT2'])) as { data: string; command: string }
    expect(msg.command).toBe('message')
    expect(JSON.parse(msg.data)).toEqual({
      action: 'set_tokens',
      'network_id:token_addresses': ['solana:MINT1', 'solana:MINT2'],
    })
  })

  it('reads a G1 update', () => {
    const raw = JSON.stringify({
      c: 'G1',
      n: 'solana',
      p: 0.0421,
      pa: 'POOL',
      pp: -18,
      r: 52000,
      t: 1780840630,
      ta: 'MINT',
    })
    expect(parseTick(raw)).toEqual({
      at: 1780840630000,
      mint: 'MINT',
      pool: 'POOL',
      priceUsd: 0.0421,
      reserveUsd: 52000,
    })
  })

  it('also reads it inside an ActionCable message, and ignores everything else', () => {
    expect(parseTick(JSON.stringify({ message: { c: 'G1', n: 'solana', p: 2, ta: 'M' } }))?.priceUsd).toBe(2)
    expect(parseTick(JSON.stringify({ type: 'welcome' }))).toBeNull()
    expect(parseTick(JSON.stringify({ c: 'G1', n: 'eth', p: 2, ta: 'M' }))).toBeNull()
    expect(parseTick(JSON.stringify({ c: 'G1', n: 'solana', p: null, ta: 'M' }))).toBeNull()
    expect(parseTick('not json')).toBeNull()
  })
})
