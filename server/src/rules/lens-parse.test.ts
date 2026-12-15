import { describe, expect, it } from 'vitest'

import { extractSignalTimestamp, extractSourceTag, parseSignalText } from './lens-parse'

describe('parseSignalText', () => {
  it('parses the multi-line reference SOL LONG message cleanly', () => {
    const msg = `SOL LONG

Entry: $100

Target: $110

Stop loss: $95`
    const { draft, warnings } = parseSignalText(msg)
    expect(warnings).toEqual([])
    expect(draft).toMatchObject({
      callerLeverage: null,
      entry: 100,
      parseConfidence: 'high',
      side: 'long',
      stopLoss: 95,
      symbolOrMint: 'SOL',
      targets: [110],
    })
  })

  it('parses entry zones, multi-TP lines, leverage, and X caller handle without confusing R:R 2.5x for leverage', () => {
    const msg = `🔥 $JUP LONG 10x
Entry zone: $0.82 - $0.85
TP1: $0.92
TP2: $1.00
TP3: $1.12
SL: $0.77
R:R 2.5x
https://x.com/sol_chartist/status/189999999`
    const { draft } = parseSignalText(msg)
    expect(draft).toMatchObject({
      callerLeverage: 10,
      entry: [0.82, 0.85],
      parseConfidence: 'high',
      side: 'long',
      sourceTag: '@sol_chartist',
      stopLoss: 0.77,
      symbolOrMint: 'JUP',
      targets: [0.92, 1.0, 1.12],
    })
  })

  it('parses inline compact setups and short setups sorted descending', () => {
    const { draft } = parseSignalText('BTC/USDT SHORT 15x | Entry 96,500 | Targets: 94,000 / 92,000 | SL 98,200')
    expect(draft).toMatchObject({
      callerLeverage: 15,
      entry: 96500,
      parseConfidence: 'high',
      side: 'short',
      stopLoss: 98200,
      symbolOrMint: 'BTC',
      targets: [94000, 92000],
    })
  })

  it('infers short side from level geometry when direction keyword is omitted', () => {
    const { draft } = parseSignalText('ETH | Entry: 3500 | TP: 3200 | SL: 3650')
    expect(draft?.side).toBe('short')
    expect(draft?.parseConfidence).toBe('high')
  })

  it('preserves full Base58 Solana mint address for long-tail token setups', () => {
    const mint = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm'
    const { draft } = parseSignalText(`${mint}\nBuy at CMP\nTP: 2.40 / 3.10\nSL: 1.55`)
    expect(draft?.symbolOrMint).toBe(mint)
    expect(draft?.entry).toBeNull()
    expect(draft?.parseConfidence).toBe('high')
  })

  it('flags missing stop-loss honestly without inventing one', () => {
    const { draft, warnings } = parseSignalText('$BONK LONG Entry 0.000025 Target 0.000035')
    expect(draft?.stopLoss).toBeNull()
    expect(draft?.parseConfidence).toBe('medium')
    expect(warnings).toContain('Stop-loss was not found in the signal.')
  })

  it('parses pulse://lens share links', () => {
    const { draft } = parseSignalText(
      'pulse://lens?symbol=SOL&side=long&entry=100&tp=110,120&sl=95&src=%40orca&ts=1700000000000',
    )
    expect(draft).toMatchObject({
      entry: 100,
      parseConfidence: 'high',
      side: 'long',
      signalTimestampMs: 1_700_000_000_000,
      sourceTag: '@orca',
      stopLoss: 95,
      symbolOrMint: 'SOL',
      targets: [110, 120],
    })
  })

  it('extracts Telegram and forwarded source tags', () => {
    expect(extractSourceTag('Check https://t.me/solana_alpha_vip/442')).toBe('t.me/solana_alpha_vip')
    expect(extractSourceTag('Forwarded from Whale Sniper Desk\nSOL LONG')).toBe('Whale Sniper Desk')
  })

  it('L3: extracts relative and ISO signal timestamps, and returns null when absent', () => {
    const now = 1_700_000_000_000
    expect(extractSignalTimestamp('SOL LONG Entry 100 TP 110 SL 95 (posted 20 min ago)', now)).toBe(now - 20 * 60_000)
    expect(extractSignalTimestamp('2h ago · ETH SHORT Entry 3500', now)).toBe(now - 2 * 3_600_000)
    expect(extractSignalTimestamp('2023-11-14T22:00:00Z SOL LONG', now)).toBe(Date.parse('2023-11-14T22:00:00Z'))
    expect(extractSignalTimestamp('SOL LONG Entry 100 TP 110 SL 95', now)).toBeNull()
    const { draft } = parseSignalText('SOL LONG Entry 100 TP 110 SL 95 · posted 15 min ago', now)
    expect(draft?.signalTimestampMs).toBe(now - 15 * 60_000)
  })
})
