import { Hono } from 'hono'

import type { HistoryItem, HistoryResponse } from '../api-types'
import { fail } from '../http'
import { buildHistoryCsv } from '../rules/csv'
import { mergeHistory, type ChainSignatureEntry } from '../rules/history'
import { activityLogsOf } from '../services/activity-store'
import { solPriceUsd } from '../services/coingecko/rest'
import { perpLogsOf } from '../services/perp-store'
import { isPulseMarketsConfigured, pulseMarketsEnv } from '../services/pulse-markets/client'
import { listReconciliations } from '../services/reconciliation'
import { recentSignatures } from '../services/transfer-build'
import { transfersOf } from '../services/transfer-store'
import { tradesOf } from '../services/trade-store'
import { inspectTransactions } from '../services/tx-enrich'
import { findUser } from '../services/user-store'
import { walletFromRequest } from './auth'

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`
const nameOf = (wallet: string) => {
  const handle = findUser(wallet)?.handle
  return handle ? `${handle}@pulse` : short(wallet)
}
const amountText = (n: number) =>
  n >= 1000 ? n.toLocaleString('en-US', { maximumFractionDigits: 0 }) : n.toPrecision(4).replace(/\.?0+$/, '')

export const history = new Hono()

/**
 * Your activity: swaps, sends, perps, Versus pairs, and Pulse Exclusive stakes made through Pulse,
 * plus the wallet's other recent on-chain transactions decoded with exact network fees.
 */
history.get('/history', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to see your history.')

  const solUsd = await solPriceUsd()
    .then((r) => r.value.solana?.usd ?? null)
    .catch(() => null)

  const pulse: HistoryItem[] = []
  for (const t of tradesOf(wallet)) {
    pulse.push({
      at: t.at,
      cluster: 'mainnet',
      id: `trade:${t.at}:${t.mint}`,
      kind: t.side,
      ok: true,
      signature: t.signature,
      subtitle: 'Jupiter Swap · Solana Mainnet',
      title: `${t.side === 'buy' ? 'Bought' : 'Sold'} ${amountText(t.tokens)} ${t.symbol}`,
      tokenAmount: `${t.side === 'buy' ? '+' : '−'}${amountText(t.tokens)} ${t.symbol}`,
      usd: t.usd,
    })
  }
  for (const t of transfersOf(wallet)) {
    const out = t.from === wallet
    pulse.push({
      at: t.at,
      cluster: 'mainnet',
      id: `transfer:${t.signature}`,
      kind: out ? (t.pay ? 'paid' : 'sent') : 'received',
      ok: true,
      signature: t.signature,
      subtitle: out ? `To ${nameOf(t.to)} · Solana Mainnet` : `From ${nameOf(t.from)} · Solana Mainnet`,
      title: out
        ? `${t.pay ? 'Paid' : 'Sent'} ${t.amount} ${t.symbol} to ${nameOf(t.to)}`
        : `Received ${t.amount} ${t.symbol} from ${nameOf(t.from)}`,
      tokenAmount: `${out ? '−' : '+'}${t.amount} ${t.symbol}`,
      usd: t.usd,
    })
  }

  for (const p of perpLogsOf(wallet)) {
    pulse.push({
      at: p.at,
      cluster: 'mainnet',
      id: `perp:${p.signature ?? p.at}`,
      kind: 'perp',
      ok: true,
      signature: p.signature,
      subtitle: 'Phoenix Perps · Solana Mainnet',
      title: p.title,
      usd: p.usd,
    })
  }

  for (const a of activityLogsOf(wallet)) {
    pulse.push({
      at: a.at,
      cluster: a.cluster,
      feeSol: a.feeSol,
      feeUsd: a.feeSol !== null && solUsd !== null ? a.feeSol * solUsd : null,
      id: `activity:${a.signature ?? `${a.kind}:${a.at}`}`,
      kind: a.kind,
      ok: a.ok,
      signature: a.signature,
      subtitle: a.subtitle,
      title: a.title,
      tokenAmount: a.tokenAmount,
      usd: a.usd,
    })
  }

  // Include recent Pulse Exclusive Devnet signatures not already logged in activity-store
  // so stakes placed before activity logging was enabled still show up cleanly.
  if (isPulseMarketsConfigured() && pulseMarketsEnv().cluster === 'devnet') {
    const loggedSigs = new Set(pulse.map((p) => p.signature).filter((s): s is string => s !== null))
    try {
      const devResp = await fetch(pulseMarketsEnv().rpc, {
        body: JSON.stringify({
          id: 1,
          jsonrpc: '2.0',
          method: 'getSignaturesForAddress',
          params: [wallet, { limit: 10 }],
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
        signal: AbortSignal.timeout(3_000),
      })
      if (devResp.ok) {
        const json = (await devResp.json()) as {
          result?: { blockTime: number | null; err: unknown; signature: string }[]
        }
        for (const s of json.result ?? []) {
          if (loggedSigs.has(s.signature) || s.blockTime === null) continue
          pulse.push({
            at: s.blockTime * 1000,
            cluster: 'devnet',
            feeSol: 0.000005,
            feeUsd: solUsd !== null ? 0.000005 * solUsd : null,
            id: `devnet:${s.signature}`,
            kind: 'stake',
            ok: s.err === null,
            signature: s.signature,
            subtitle: 'Pulse Exclusive · Solana Devnet',
            title: s.err === null ? 'Pulse Exclusive on-chain tx' : 'Failed Devnet transaction',
            tokenAmount: null,
            usd: null,
          })
        }
      }
    } catch {
      // Devnet RPC unavailable — Mainnet history still loads normally.
    }
  }

  let chain: ChainSignatureEntry[] = []
  let chainMissing = false
  try {
    const sigs = await recentSignatures(wallet, 20)
    const decoded = await inspectTransactions(
      wallet,
      sigs.map((s) => s.signature),
      solUsd,
      15,
    )
    chain = sigs.map((s) => {
      const info = decoded.get(s.signature)
      return {
        at: s.blockTime === null ? null : s.blockTime * 1000,
        feeSol: info?.feeSol ?? null,
        feeUsd: info?.feeUsd ?? null,
        kind: info?.kind ?? 'other',
        ok: s.err === null,
        signature: s.signature,
        subtitle: info?.subtitle ?? (s.err === null ? 'Confirmed on Solana' : 'Transaction reverted on Solana'),
        title: info?.title ?? (s.err === null ? 'Wallet activity' : 'Failed transaction'),
        tokenAmount: info?.tokenAmount ?? null,
        usd: info?.usd ?? null,
      }
    })
  } catch {
    chainMissing = true
  }
  return c.json({ chainMissing, items: mergeHistory(pulse, chain) } satisfies HistoryResponse)
})

/** H2: CSV export of the user's Pulse trade, transfer, perp, and activity ledger. */
history.get('/history/export.csv', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to export your trade history.')

  const rows: HistoryItem[] = []
  for (const t of tradesOf(wallet)) {
    rows.push({
      at: t.at,
      cluster: 'mainnet',
      id: `trade:${t.at}:${t.mint}`,
      kind: t.side,
      ok: true,
      signature: t.signature,
      subtitle: 'Jupiter Swap',
      title: `${t.side === 'buy' ? 'Bought' : 'Sold'} ${amountText(t.tokens)} ${t.symbol}`,
      tokenAmount: `${t.side === 'buy' ? '+' : '-'}${amountText(t.tokens)} ${t.symbol}`,
      usd: t.usd,
    })
  }
  for (const t of transfersOf(wallet)) {
    const out = t.from === wallet
    rows.push({
      at: t.at,
      cluster: 'mainnet',
      id: `transfer:${t.signature}`,
      kind: out ? (t.pay ? 'paid' : 'sent') : 'received',
      ok: true,
      signature: t.signature,
      subtitle: out ? `To ${nameOf(t.to)}` : `From ${nameOf(t.from)}`,
      title: `${out ? 'Sent' : 'Received'} ${t.amount} ${t.symbol}`,
      tokenAmount: `${out ? '-' : '+'}${t.amount} ${t.symbol}`,
      usd: t.usd,
    })
  }
  for (const p of perpLogsOf(wallet)) {
    rows.push({
      at: p.at,
      cluster: 'mainnet',
      id: `perp:${p.signature ?? p.at}`,
      kind: 'perp',
      ok: true,
      signature: p.signature,
      subtitle: 'Phoenix Perps',
      title: p.title,
      usd: p.usd,
    })
  }
  for (const a of activityLogsOf(wallet)) {
    rows.push({
      at: a.at,
      cluster: a.cluster,
      feeSol: a.feeSol,
      id: `activity:${a.signature ?? a.at}`,
      kind: a.kind,
      ok: a.ok,
      signature: a.signature,
      subtitle: a.subtitle,
      title: a.title,
      tokenAmount: a.tokenAmount,
      usd: a.usd,
    })
  }
  rows.sort((a, b) => b.at - a.at)
  const csv = buildHistoryCsv(rows)
  c.header('content-type', 'text/csv; charset=utf-8')
  c.header('content-disposition', 'attachment; filename="pulse-history.csv"')
  return c.body(csv)
})

/** H3: Current unified reconciliation records across swaps, exits, perps, and Versus. */
history.get('/history/reconciliations', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in first.')
  return c.json({ records: listReconciliations(wallet) })
})
