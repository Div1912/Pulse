import { describe, expect, it } from 'vitest'

import { mergeCandles, parseCandle, setPoolsMessage, subscribeOhlcvMessage } from './ohlcv-stream'

describe('CoinGecko OHLCV stream', () => {
  it('subscribes to OnchainOHLCV and sets Solana pools for an interval', () => {
    expect(JSON.parse(subscribeOhlcvMessage())).toEqual({
      command: 'subscribe',
      identifier: '{"channel":"OnchainOHLCV"}',
    })
    const msg = JSON.parse(setPoolsMessage(['POOL1'], '5m')) as { data: string; command: string }
    expect(msg.command).toBe('message')
    expect(JSON.parse(msg.data)).toEqual({
      action: 'set_pools',
      interval: '5m',
      'network_id:pool_addresses': ['solana:POOL1'],
      token: 'base',
    })
  })

  it('reads a G3 candle and ignores everything else', () => {
    const raw = JSON.stringify({
      c: 1.2,
      ch: 'G3',
      h: 1.3,
      i: '1m',
      l: 1.0,
      n: 'solana',
      o: 1.1,
      pa: 'POOL',
      t: 1780840620,
      to: 'base',
      v: 5400,
    })
    expect(parseCandle(raw)).toEqual({ candle: [1780840620, 1.1, 1.3, 1.0, 1.2, 5400], interval: '1m', pool: 'POOL' })
    expect(parseCandle(JSON.stringify({ message: JSON.parse(raw) }))?.pool).toBe('POOL')
    expect(parseCandle(JSON.stringify({ ...JSON.parse(raw), c: null }))).toBeNull()
    expect(parseCandle(JSON.stringify({ ...JSON.parse(raw), n: 'eth' }))).toBeNull()
    expect(parseCandle(JSON.stringify({ type: 'ping', message: 1 }))).toBeNull()
    expect(parseCandle('not json')).toBeNull()
  })

  it('lays streamed candles over the REST history', () => {
    const merged = mergeCandles(
      [
        [120, 2, 2, 2, 2, 1],
        [60, 1, 1, 1, 1, 1],
      ],
      [
        [120, 2, 3, 2, 3, 9],
        [180, 3, 3, 3, 3, 1],
      ],
    )
    expect(merged.map((c) => c[0])).toEqual([60, 120, 180])
    expect(merged[1]).toEqual([120, 2, 3, 2, 3, 9])
  })
})
