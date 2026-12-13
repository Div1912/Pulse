import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

/** Sends made through Pulse that the chain confirmed. Used for history, recent contacts and look-alike checks. */
const FILE = dataFile('transfers.json', process.env.TRANSFERS_FILE)
const MAX = 5000

export interface StoredTransfer {
  at: number
  from: string
  to: string
  mint: string
  symbol: string
  /** Exact decimal text. */
  amount: string
  usd: number | null
  signature: string
  memo: string | null
  /** True when it paid a Solana Pay request (Scan & Pay). */
  pay: boolean
}

let transfers: StoredTransfer[] | null = null

function load(): StoredTransfer[] {
  if (transfers) return transfers
  try {
    transfers = readJson<StoredTransfer[]>(FILE)
  } catch {
    transfers = []
  }
  return transfers
}

export function logTransfer(t: StoredTransfer) {
  const list = load()
  list.push(t)
  if (list.length > MAX) list.splice(0, list.length - MAX)
  writeJson(FILE, list)
}

/** Sent or received by `wallet`, newest first. */
export const transfersOf = (wallet: string) =>
  load()
    .filter((t) => t.from === wallet || t.to === wallet)
    .sort((a, b) => b.at - a.at)

/** Wallets `wallet` has sent to, most recent first. */
export function recipientsOf(wallet: string): { to: string; lastAt: number }[] {
  const seen = new Map<string, number>()
  for (const t of load()) if (t.from === wallet) seen.set(t.to, Math.max(seen.get(t.to) ?? 0, t.at))
  return [...seen.entries()].map(([to, lastAt]) => ({ lastAt, to })).sort((a, b) => b.lastAt - a.lastAt)
}
