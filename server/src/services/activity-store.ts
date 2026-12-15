import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { HistoryKind } from '../api-types'

/**
 * Persisted log of Pulse Exclusive (stakes, claims, refunds, faucet) and Versus Live pair transactions
 * so they appear in the user's History screen with exact titles, details, fees, and cluster links.
 */
const FILE = dataFile('activity.json', process.env.ACTIVITY_FILE)
const MAX_ENTRIES = 6000

export interface ActivityLog {
  at: number
  cluster: 'mainnet' | 'devnet'
  feeSol: number | null
  kind: HistoryKind
  ok: boolean
  signature: string | null
  subtitle: string | null
  title: string
  tokenAmount: string | null
  usd: number | null
  wallet: string
}

let logs: ActivityLog[] | null = null

function load(): ActivityLog[] {
  if (logs) return logs
  try {
    logs = readJson<ActivityLog[]>(FILE)
  } catch {
    logs = []
  }
  return logs
}

export function logActivity(entry: ActivityLog) {
  const list = load()
  if (entry.signature && list.some((l) => l.wallet === entry.wallet && l.signature === entry.signature)) return
  list.push(entry)
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES)
  writeJson(FILE, list)
}

export const activityLogsOf = (wallet: string) => load().filter((l) => l.wallet === wallet)

export const hasActivitySignature = (wallet: string, signature: string) =>
  load().some((l) => l.wallet === wallet && l.signature === signature)
