import type { HistoryItem, HistoryKind } from '../api-types'

export interface ChainSignatureEntry {
  at: number | null
  feeSol?: number | null
  feeUsd?: number | null
  kind?: HistoryKind
  ok: boolean
  signature: string
  subtitle?: string | null
  title?: string | null
  tokenAmount?: string | null
  usd?: number | null
}

/**
 * Joins Pulse's own records with the wallet's recent on-chain signatures, newest first, without duplicates.
 * Also enriches matching Pulse records with their exact on-chain network fee when decoded.
 */
export function mergeHistory(pulse: HistoryItem[], chain: ChainSignatureEntry[], limit = 60): HistoryItem[] {
  const chainBySig = new Map(chain.map((c) => [c.signature, c]))
  const known = new Set<string>()
  const enrichedPulse: HistoryItem[] = pulse.map((p) => {
    if (p.signature) known.add(p.signature)
    const c = p.signature ? chainBySig.get(p.signature) : undefined
    if (!c) return p
    return {
      ...p,
      feeSol: p.feeSol ?? c.feeSol ?? null,
      feeUsd: p.feeUsd ?? c.feeUsd ?? null,
    }
  })

  const other: HistoryItem[] = chain
    .filter((c) => !known.has(c.signature) && c.at !== null)
    .map((c) => ({
      at: c.at as number,
      cluster: 'mainnet',
      feeSol: c.feeSol ?? null,
      feeUsd: c.feeUsd ?? null,
      id: `chain:${c.signature}`,
      kind: c.kind ?? 'other',
      ok: c.ok,
      signature: c.signature,
      subtitle: c.subtitle ?? null,
      title: c.title ?? (c.ok ? 'Wallet activity' : 'Failed transaction'),
      tokenAmount: c.tokenAmount ?? null,
      usd: c.usd ?? null,
    }))
  return [...enrichedPulse, ...other].sort((a, b) => b.at - a.at).slice(0, limit)
}
