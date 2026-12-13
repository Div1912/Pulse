import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { LoggedTrade } from '../rules/positions'

/** Stand-in for the `trades` table until Postgres is set up. Only swaps that Jupiter confirmed are logged. */
const FILE = dataFile('trades.json', process.env.TRADES_FILE)

export interface StoredTrade extends LoggedTrade {
  wallet: string
  at: number
  signature: string | null
}

let trades: StoredTrade[] | null = null

function load(): StoredTrade[] {
  if (trades) return trades
  try {
    trades = readJson<StoredTrade[]>(FILE)
  } catch {
    trades = []
  }
  return trades
}

export function logTrade(trade: StoredTrade) {
  load().push(trade)
  writeJson(FILE, trades)
}

export const tradesOf = (wallet: string) => load().filter((t) => t.wallet === wallet)
