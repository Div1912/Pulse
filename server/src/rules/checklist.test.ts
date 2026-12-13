import { describe, expect, it } from 'vitest'

import { buildChecklist } from './checklist'
import type { SafetyInput } from './safety'

const now = Date.parse('2026-12-13T12:00:00Z')
const base: SafetyInput = {
  createdAt: '2026-11-01T00:00:00Z',
  dataAgeMs: 0,
  freezeAuthority: 'no',
  gtScore: 82,
  isHoneypot: false,
  isMajor: false,
  liquidityChange1hPct: null,
  liquidityUsd: 1_200_000,
  mintAuthority: 'no',
  now,
  top10Pct: 18,
}
const find = (items: ReturnType<typeof buildChecklist>, id: string) => items.find((x) => x.id === id)

describe('checklist', () => {
  it('marks a healthy token ok, with the missing 1 h history unknown', () => {
    const items = buildChecklist(base)
    expect(items.map((x) => x.id)).toEqual([
      'liquidity',
      'liquidity-trend',
      'top10',
      'mint-authority',
      'freeze-authority',
      'score',
      'age',
      'honeypot',
    ])
    expect(find(items, 'liquidity')).toMatchObject({ detail: '$1.2M', status: 'ok' })
    expect(find(items, 'liquidity-trend')?.status).toBe('unknown')
    expect(items.filter((x) => x.status === 'ok')).toHaveLength(7)
  })

  it('flags the same conditions as the safety rules', () => {
    const items = buildChecklist({
      ...base,
      liquidityUsd: 9_000,
      mintAuthority: 'yes',
      top10Pct: 80,
      freezeAuthority: 'yes',
    })
    expect(find(items, 'liquidity')?.status).toBe('bad')
    expect(find(items, 'top10')?.status).toBe('bad')
    expect(find(items, 'mint-authority')?.status).toBe('bad')
    expect(find(items, 'freeze-authority')?.status).toBe('warn')
  })

  it('treats majors as known tokens for authority checks', () => {
    const items = buildChecklist({ ...base, isMajor: true, mintAuthority: 'yes' })
    expect(find(items, 'mint-authority')).toMatchObject({ status: 'ok', detail: 'Well-known token' })
  })
})
