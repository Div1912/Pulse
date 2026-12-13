import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { LoggedTrade } from '../rules/positions'

/** Stand-in for the `trades` table until Postgres is set up. Only swaps that Jupiter confirmed are logged. */
const FILE = process.env.TRADES_FILE ?? fileURLToPath(new URL('../../data/trades.json', import.meta.url))

export interface StoredTrade extends LoggedTrade {
  wallet: string
  at: number
  signature: string | null
}

let trades: StoredTrade[] | null = null

function load(): StoredTrade[] {
  if (trades) return trades
  try {
    trades = JSON.parse(readFileSync(FILE, 'utf8')) as StoredTrade[]
  } catch {
    trades = []
  }
  return trades
}

export function logTrade(trade: StoredTrade) {
  load().push(trade)
  mkdirSync(dirname(FILE), { recursive: true })
  writeFileSync(FILE, JSON.stringify(trades, null, 2))
}

export const tradesOf = (wallet: string) => load().filter((t) => t.wallet === wallet)
