import { describe, expect, it } from 'vitest'

import { mergeSyncedSettings } from './settings-store'

describe('settings-store per-key LWW merge (C3)', () => {
  it('keeps newer timestamps per key and rejects stale overwrites across devices', () => {
    const deviceA = {
      buyPresets: { updatedAt: 2000, value: [10, 50, 100, 250] },
      lensRiskBudgetUsd: { updatedAt: 1000, value: 15 },
    }
    const deviceB = {
      buyPresets: { updatedAt: 1500, value: [5, 10, 20, 40] }, // stale vs deviceA
      lensRiskBudgetUsd: { updatedAt: 2500, value: 30 }, // newer vs deviceA
    }
    const merged = mergeSyncedSettings(deviceA, deviceB)
    expect(merged.buyPresets?.value).toEqual([10, 50, 100, 250])
    expect(merged.lensRiskBudgetUsd?.value).toBe(30)
  })
})
