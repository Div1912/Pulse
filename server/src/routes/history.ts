import { Hono } from 'hono'

import type { HistoryItem, HistoryResponse } from '../api-types'
import { fail } from '../http'
import { mergeHistory } from '../rules/history'
import { perpLogsOf } from '../services/perp-store'
import { recentSignatures } from '../services/transfer-build'
import { transfersOf } from '../services/transfer-store'
import { tradesOf } from '../services/trade-store'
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
 * Your activity: swaps and sends made through Pulse (with names and amounts), plus the wallet's other recent
 * on-chain transactions (signature, time and success only). Practice trades are not here.
 */
history.get('/history', async (c) => {
  const wallet = await walletFromRequest(c.req.header('authorization'))
  if (!wallet) return fail(c, 401, 'unauthorized', 'Sign in to see your history.')

  const pulse: HistoryItem[] = []
  for (const t of tradesOf(wallet)) {
    pulse.push({
      at: t.at,
      id: `trade:${t.at}:${t.mint}`,
      kind: t.side,
      ok: true,
      signature: t.signature,
      title: `${t.side === 'buy' ? 'Bought' : 'Sold'} ${amountText(t.tokens)} ${t.symbol}`,
      usd: t.usd,
    })
  }
  for (const t of transfersOf(wallet)) {
    const out = t.from === wallet
    pulse.push({
      at: t.at,
      id: `transfer:${t.signature}`,
      kind: out ? (t.pay ? 'paid' : 'sent') : 'received',
      ok: true,
      signature: t.signature,
      title: out
        ? `${t.pay ? 'Paid' : 'Sent'} ${t.amount} ${t.symbol} to ${nameOf(t.to)}`
        : `Received ${t.amount} ${t.symbol} from ${nameOf(t.from)}`,
      usd: t.usd,
    })
  }

  for (const p of perpLogsOf(wallet)) {
    pulse.push({
      at: p.at,
      id: `perp:${p.signature ?? p.at}`,
      kind: 'perp',
      ok: true,
      signature: p.signature,
      title: p.title,
      usd: p.usd,
    })
  }

  let chain: { at: number | null; ok: boolean; signature: string }[] = []
  let chainMissing = false
  try {
    chain = (await recentSignatures(wallet, 25)).map((s) => ({
      at: s.blockTime === null ? null : s.blockTime * 1000,
      ok: s.err === null,
      signature: s.signature,
    }))
  } catch {
    chainMissing = true
  }
  return c.json({ chainMissing, items: mergeHistory(pulse, chain) } satisfies HistoryResponse)
})
