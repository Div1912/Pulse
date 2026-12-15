import { describe, expect, it } from 'vitest'

import { canStartConflictingAction, recordReconciliation, resetReconciliationStore } from './reconciliation'

describe('Unified Reconciliation Service (H3)', () => {
  const WALLET = 'WalletReconcile111111111111111111111111111'

  it('reconciles matched intents, detects manual external changes, and blocks conflicting actions on UNKNOWN', () => {
    resetReconciliationStore()

    const matched = recordReconciliation(WALLET, {
      actualQty: 2,
      instrumentKey: 'SOL',
      intendedQty: 2,
      intendedSummary: 'Buy 2 SOL',
      txStatus: 'confirmed',
      venue: 'swap',
    })
    expect(matched.status).toBe('matched')
    expect(canStartConflictingAction(WALLET, 'swap', 'SOL').allowed).toBe(true)

    const manual = recordReconciliation(WALLET, {
      actualQty: 0,
      externalChangeDetected: true,
      instrumentKey: 'SOL-PERP',
      intendedQty: 1,
      intendedSummary: 'Long 1 SOL perp',
      txStatus: 'confirmed',
      venue: 'perp',
    })
    expect(manual.status).toBe('manual_change')
    expect(manual.manualChangeDetected).toBe(true)

    const unknown = recordReconciliation(WALLET, {
      actualQty: null,
      instrumentKey: 'SOL/ETH',
      intendedQty: 4,
      intendedSummary: 'Open SOL/ETH Versus pair',
      txStatus: 'unknown',
      venue: 'versus',
    })
    expect(unknown.blocksConflictingActions).toBe(true)
    const gate = canStartConflictingAction(WALLET, 'versus', 'SOL/ETH')
    expect(gate.allowed).toBe(false)
    expect(gate.reason).toContain('UNKNOWN')

    // Once resolved to confirmed, conflicting actions are allowed again.
    recordReconciliation(WALLET, {
      actualQty: 4,
      instrumentKey: 'SOL/ETH',
      intendedQty: 4,
      intendedSummary: 'Open SOL/ETH Versus pair',
      txStatus: 'confirmed',
      venue: 'versus',
    })
    expect(canStartConflictingAction(WALLET, 'versus', 'SOL/ETH').allowed).toBe(true)
  })
})
