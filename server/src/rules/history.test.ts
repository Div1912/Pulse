import { describe, expect, it } from 'vitest'

import type { HistoryItem } from '../api-types'
import { mergeHistory } from './history'

const item = (at: number, signature: string | null): HistoryItem => ({
  at,
  id: `p:${at}`,
  kind: 'buy',
  ok: true,
  signature,
  title: 'Bought X',
  usd: 1,
})

describe('history merge', () => {
  it('keeps Pulse records, adds other chain activity once, newest first', () => {
    const out = mergeHistory(
      [item(100, 'A'), item(300, null)],
      [
        { at: 100, ok: true, signature: 'A' },
        { at: 200, ok: false, signature: 'B' },
        { at: null, ok: true, signature: 'C' },
      ],
    )
    expect(out.map((i) => i.at)).toEqual([300, 200, 100])
    expect(out[1]).toMatchObject({ kind: 'other', ok: false, signature: 'B', title: 'Failed transaction' })
  })
  it('caps the list', () => {
    const many = Array.from({ length: 10 }, (_, i) => item(i, null))
    expect(mergeHistory(many, [], 3)).toHaveLength(3)
  })
})
