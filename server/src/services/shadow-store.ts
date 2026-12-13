import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { ShadowRecord } from '../rules/shadow'

/** Shadow Swap records, newest last. Only real Pulse swaps get one; practice trades never do. */
const FILE = dataFile('shadows.json', process.env.SHADOWS_FILE)
const KEEP = 2000

let records: ShadowRecord[] | null = null

export function allShadows(): ShadowRecord[] {
  if (records) return records
  try {
    records = readJson<ShadowRecord[]>(FILE)
  } catch {
    records = []
  }
  return records
}

export function saveShadow(record: ShadowRecord) {
  const list = allShadows()
  const i = list.findIndex((r) => r.id === record.id)
  if (i >= 0) list[i] = record
  else list.push(record)
  if (list.length > KEEP) list.splice(0, list.length - KEEP)
  writeJson(FILE, records)
}

export const shadowsOf = (wallet: string) => allShadows().filter((r) => r.wallet === wallet)
