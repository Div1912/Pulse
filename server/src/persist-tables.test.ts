import { describe, expect, it } from 'vitest'

import { diffRows, TABLE_STORES } from './persist-tables'

describe('table-backed stores', () => {
  it('round-trips follows in order', () => {
    const codec = TABLE_STORES.follows!
    const data = { U1: ['B', 'A'], U2: ['C'] }
    const rows = codec.encode(data)
    expect(rows.follows).toHaveLength(3)
    expect(rows.follows![0]).toMatchObject({ followed_wallet: 'B', id: 'U1:B', position: 0, user_wallet: 'U1' })
    expect(codec.decode(rows)).toEqual(data)
  })

  it('round-trips push tokens, alerts and alert state', () => {
    const codec = TABLE_STORES.alerts!
    const data = {
      alerts: [
        {
          at: 1,
          caption: 'c',
          id: 'a1',
          label: null,
          mint: 'M',
          readAt: null,
          symbol: 'S',
          title: 't',
          type: 'held_drop',
          user: 'U',
        },
      ],
      enabled: { U: { drop: false, pushToken: 'tok' } },
      seen: { U: ['k1'] },
      summaryDay: { U: '2026-12-13' },
    }
    const rows = codec.encode(data)
    expect(rows.push_tokens![0]).toMatchObject({ drop: false, id: 'U', push_token: 'tok', pull: null })
    expect(codec.decode(rows)).toEqual(data)
    expect(codec.empty({ alert_state: [], alerts: [], push_tokens: [] })).toBe(true)
  })

  it('sends only changed rows and deletes removed ones', () => {
    const before = new Map([
      ['a', JSON.stringify({ id: 'a', v: 1 })],
      ['b', JSON.stringify({ id: 'b', v: 1 })],
    ])
    expect(
      diffRows(before, [
        { id: 'a', v: 1 },
        { id: 'c', v: 2 },
      ]),
    ).toEqual({ remove: ['b'], upsert: [{ id: 'c', v: 2 }] })
  })
})
