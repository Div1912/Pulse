import { describe, expect, it } from 'vitest'

import type { HistoryItem } from '../api-types'
import { buildHistoryCsv, escapeCsvCell } from './csv'

describe('CSV export & escaping (H2)', () => {
  it('escapes commas, quotes, newlines, and neutralizes formula injection', () => {
    expect(escapeCsvCell('hello, "world"')).toBe('"hello, ""world"""')
    expect(escapeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"')
    expect(escapeCsvCell('+100 SOL')).toBe("'+100 SOL")
    expect(escapeCsvCell('normal')).toBe('normal')
  })

  it('builds a headered CSV from history rows', () => {
    const items: HistoryItem[] = [
      {
        at: Date.parse('2026-12-15T12:00:00.000Z'),
        feeSol: 0.000005,
        id: '1',
        kind: 'buy',
        ok: true,
        signature: '5abc123',
        subtitle: 'Jupiter Swap',
        title: 'Bought 1.5 SOL',
        tokenAmount: '+1.5 SOL',
        usd: 275.5,
      },
    ]
    const csv = buildHistoryCsv(items)
    const lines = csv.split('\n')
    expect(lines[0]).toBe('date,side,token,qty,price,fee,tx')
    expect(lines[1]).toContain('2026-12-15T12:00:00.000Z,buy,Bought 1.5 SOL')
    expect(lines[1]).toContain('275.50,0.000005 SOL,5abc123')
  })
})
