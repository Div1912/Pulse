import type { HistoryItem } from '../api-types'

/** Joins Pulse's own records with the wallet's recent on-chain signatures, newest first, without duplicates. */
export function mergeHistory(
  pulse: HistoryItem[],
  chain: { at: number | null; ok: boolean; signature: string }[],
  limit = 60,
): HistoryItem[] {
  const known = new Set(pulse.map((i) => i.signature).filter((s): s is string => s !== null))
  const other: HistoryItem[] = chain
    .filter((c) => !known.has(c.signature) && c.at !== null)
    .map((c) => ({
      at: c.at as number,
      id: `chain:${c.signature}`,
      kind: 'other',
      ok: c.ok,
      signature: c.signature,
      title: c.ok ? 'Wallet activity' : 'Failed transaction',
      usd: null,
    }))
  return [...pulse, ...other].sort((a, b) => b.at - a.at).slice(0, limit)
}
