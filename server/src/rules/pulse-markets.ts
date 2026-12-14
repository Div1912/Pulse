import type { PulseMarketView, PulsePhase, PulsePositionView } from '../api-types'
import type { MarketAccount, PositionAccount } from '../services/pulse-markets/layout'
import { payout } from '../services/pulse-markets/layout'
import type { MarketMeta } from '../services/pulse-markets/meta-store'
import { metaHash } from '../services/pulse-markets/meta-store'

const usd = (raw: bigint, decimals: number) => Number(raw) / 10 ** decimals

export function phaseOf(m: MarketAccount, nowSec: number): PulsePhase {
  if (m.status === 'resolved') return 'resolved'
  if (m.status === 'voided') return 'voided'
  if (m.disputed) return 'disputed'
  if (nowSec < m.lockTs) return 'open'
  if (nowSec < m.endTs) return 'locked'
  return 'settling'
}

export function marketView(
  m: MarketAccount,
  meta: MarketMeta | null,
  decimals: number,
  nowSec: number,
): PulseMarketView {
  const verified =
    meta !== null && meta.outcomes.length === m.outcomes && Buffer.from(metaHash(meta)).equals(Buffer.from(m.metaHash))
  const total = m.total
  return {
    disputeEnd: m.proposed !== null ? m.disputeEnd : null,
    endTs: m.endTs,
    feeBps: m.feeBps,
    id: m.id.toString(),
    kind: m.kind,
    lockTs: m.lockTs,
    outcomes: m.totals.map((t, index) => {
      const losing = total - t
      const per = t === 0n ? null : Number(payout(t, t, losing, m.feeBps)) / Number(t)
      return {
        index,
        label: meta?.outcomes[index] ?? `Outcome ${index + 1}`,
        payoutPerDollar: per === null ? null : Math.round(per * 100) / 100,
        share: total === 0n ? 0 : Number(t) / Number(total),
        totalUsd: usd(t, decimals),
      }
    }),
    phase: phaseOf(m, nowSec),
    proposed: m.proposed,
    question: meta?.question ?? 'Pulse market',
    symbols: meta?.symbols ?? [],
    totalUsd: usd(total, decimals),
    verified,
    winner: m.status === 'resolved' ? m.winner : null,
  }
}

export function positionView(
  p: PositionAccount,
  m: MarketAccount,
  meta: MarketMeta | null,
  decimals: number,
): PulsePositionView {
  const winning = m.totals[p.outcome] ?? 0n
  const losing = m.total - winning
  const ifWins = payout(p.amount, winning, losing, m.feeBps)
  let state: PulsePositionView['state'] = 'open'
  let amount = ifWins
  if (p.settled) state = 'paid'
  else if (m.status === 'voided') {
    state = 'refund'
    amount = p.amount
  } else if (m.status === 'resolved') {
    state = m.winner === p.outcome ? 'won' : 'lost'
    amount =
      state === 'won' ? payout(p.amount, m.totals[m.winner] ?? 0n, m.total - (m.totals[m.winner] ?? 0n), m.feeBps) : 0n
  }
  return {
    amountUsd: usd(amount, decimals),
    marketId: m.id.toString(),
    outcome: p.outcome,
    outcomeLabel: meta?.outcomes[p.outcome] ?? `Outcome ${p.outcome + 1}`,
    question: meta?.question ?? 'Pulse market',
    stakeUsd: usd(p.amount, decimals),
    state,
  }
}

export type CrankStep =
  | { id: bigint; step: 'finalize' | 'void' | 'collectFee' }
  | { at: number; feeds: string[]; id: bigint; step: 'snapshot' | 'resolve' }

/**
 * Permissionless steps the crank should take at `nowSec`:
 * - `snapshot` / `resolve` for Pyth-settled battles and price targets
 * - `finalize` for undisputed manual markets past their dispute window
 * - `void` for any open market past its resolution deadline
 * - `collectFee` for resolved markets whose protocol fee has not yet been swept to the treasury
 */
export function crankPlan(markets: MarketAccount[], nowSec: number): CrankStep[] {
  return markets.flatMap<CrankStep>((m) => {
    if (m.status === 'resolved') {
      const losing = m.total - (m.totals[m.winner] ?? 0n)
      return !m.feeTaken && m.feeBps > 0 && losing > 0n ? [{ id: m.id, step: 'collectFee' }] : []
    }
    if (m.status !== 'open') return []
    if (nowSec > m.resolveDeadline) return [{ id: m.id, step: 'void' }]
    if (m.kind === 'battle') {
      if (!m.snapshotDone && nowSec >= m.startTs && nowSec < m.endTs) {
        return [{ at: m.startTs, feeds: m.feeds.slice(0, m.outcomes), id: m.id, step: 'snapshot' }]
      }
      if (m.snapshotDone && nowSec >= m.endTs) {
        return [{ at: m.endTs, feeds: m.feeds.slice(0, m.outcomes), id: m.id, step: 'resolve' }]
      }
      return []
    }
    if (m.kind === 'target') {
      if (nowSec >= m.endTs) {
        const feed = m.feeds[0]
        return feed ? [{ at: m.endTs, feeds: [feed], id: m.id, step: 'resolve' }] : []
      }
      return []
    }
    if (m.kind === 'manual' && m.proposed !== null && !m.disputed && nowSec >= m.disputeEnd) {
      return [{ id: m.id, step: 'finalize' }]
    }
    return []
  })
}
