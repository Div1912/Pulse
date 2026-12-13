import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'

/** Perps actions sent through Pulse that the chain confirmed, for the History screen. */
const FILE = dataFile('perps.json', process.env.PERPS_FILE)

export interface PerpLog {
  wallet: string
  at: number
  signature: string | null
  title: string
  usd: number | null
}

let logs: PerpLog[] | null = null

function load(): PerpLog[] {
  if (logs) return logs
  try {
    logs = readJson<PerpLog[]>(FILE)
  } catch {
    logs = []
  }
  return logs
}

export function logPerp(entry: PerpLog) {
  load().push(entry)
  if (load().length > 5000) load().splice(0, load().length - 5000)
  writeJson(FILE, logs)
}

export const perpLogsOf = (wallet: string) => load().filter((l) => l.wallet === wallet)

export const allPerpWallets = () => [...new Set(load().map((l) => l.wallet))]
