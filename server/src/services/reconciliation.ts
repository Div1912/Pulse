import { randomUUID } from 'node:crypto'

import type { ReconcileRecord, ReconcileStatus, ReconcileVenue } from '../api-types'

/**
 * H3: Unified reconciliation service across swaps, exits, perps, and Versus.
 * Compares intended execution state vs on-chain result, detects manual external changes,
 * and enforces the safety rule: an unresolved `UNKNOWN` state blocks conflicting actions on the same instrument.
 */
export interface ReconcileInput {
  venue: ReconcileVenue
  instrumentKey: string
  intendedSummary: string
  intendedQty: number | null
  actualQty: number | null
  txStatus: 'confirmed' | 'pending' | 'failed' | 'unknown'
  /** Optional external delta detected outside Pulse (e.g., closed on Phoenix web or jup.ag). */
  externalChangeDetected?: boolean
  nowMs?: number
}

const byWallet = new Map<string, ReconcileRecord[]>()

export function resetReconciliationStore() {
  byWallet.clear()
}

export function evaluateReconciliation(input: ReconcileInput): ReconcileRecord {
  const now = input.nowMs ?? Date.now()
  let status: ReconcileStatus
  let manualChangeDetected = Boolean(input.externalChangeDetected)
  let actualSummary: string | null = null

  if (input.txStatus === 'unknown') {
    status = 'unknown'
    actualSummary = 'Chain state not confirmed yet (check again before retrying).'
  } else if (input.txStatus === 'pending') {
    status = 'pending'
    actualSummary = 'Waiting for on-chain finality.'
  } else if (input.txStatus === 'failed') {
    status = 'mismatch'
    actualSummary = 'Transaction failed on-chain; position unchanged.'
  } else if (manualChangeDetected) {
    status = 'manual_change'
    actualSummary = 'Position or order changed outside Pulse.'
  } else if (
    input.intendedQty !== null &&
    input.actualQty !== null &&
    Math.abs(input.actualQty - input.intendedQty) > Math.max(1e-6, Math.abs(input.intendedQty) * 0.02)
  ) {
    status = 'mismatch'
    actualSummary = `Expected ${input.intendedQty}, chain shows ${input.actualQty}.`
  } else {
    status = 'matched'
    actualSummary = 'On-chain state matches approved intent.'
  }

  return {
    actualSummary,
    blocksConflictingActions: status === 'unknown',
    id: randomUUID(),
    instrumentKey: input.instrumentKey,
    intendedSummary: input.intendedSummary,
    manualChangeDetected,
    status,
    updatedAt: now,
    venue: input.venue,
  }
}

export function recordReconciliation(wallet: string, input: ReconcileInput): ReconcileRecord {
  const rec = evaluateReconciliation(input)
  const list = byWallet.get(wallet) ?? []
  const filtered = list.filter((r) => !(r.venue === rec.venue && r.instrumentKey === rec.instrumentKey))
  byWallet.set(wallet, [rec, ...filtered].slice(0, 100))
  return rec
}

export function listReconciliations(wallet: string): ReconcileRecord[] {
  return [...(byWallet.get(wallet) ?? [])]
}

/** H3 safety gate: returns `{ allowed: false }` whenever an unresolved `UNKNOWN` state exists for that venue/instrument. */
export function canStartConflictingAction(
  wallet: string,
  venue: ReconcileVenue,
  instrumentKey: string,
): { allowed: boolean; reason: string | null; blockingRecord: ReconcileRecord | null } {
  const hit = (byWallet.get(wallet) ?? []).find(
    (r) => r.venue === venue && r.instrumentKey === instrumentKey && r.blocksConflictingActions,
  )
  if (!hit) return { allowed: true, blockingRecord: null, reason: null }
  return {
    allowed: false,
    blockingRecord: hit,
    reason: `Previous ${venue} action on ${instrumentKey} is still UNKNOWN. Check status again before placing a conflicting order.`,
  }
}
