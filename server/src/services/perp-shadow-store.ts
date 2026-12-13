import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { PerpShadowRecord } from '../rules/perp-shadow'

/** Perps Shadow Trade records for real perp market orders sent through Pulse, newest last. */
const FILE = dataFile('perp-shadows.json', process.env.PERP_SHADOWS_FILE)
const KEEP = 3000

let records: PerpShadowRecord[] | null = null

export function allPerpShadows(): PerpShadowRecord[] {
  if (records) return records
  try {
    records = readJson<PerpShadowRecord[]>(FILE)
  } catch {
    records = []
  }
  return records
}

export function savePerpShadow(r: PerpShadowRecord) {
  const list = allPerpShadows()
  const i = list.findIndex((x) => x.id === r.id)
  if (i >= 0) list[i] = r
  else list.push(r)
  if (list.length > KEEP) list.splice(0, list.length - KEEP)
  writeJson(FILE, records)
}

export const perpShadowsOf = (wallet: string) => allPerpShadows().filter((r) => r.wallet === wallet)
