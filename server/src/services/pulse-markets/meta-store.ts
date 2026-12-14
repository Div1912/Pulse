import { createHash } from 'node:crypto'

import { dataFile } from '../../data-dir'
import { readJson, writeJson } from '../../persist'

/** The words of a market (on-chain only its hash is kept, so anyone can check the question was not changed). */
export interface MarketMeta {
  question: string
  outcomes: string[]
  /** Token symbols for price battles, for logos in the app. */
  symbols?: string[]
}

const FILE = dataFile('pulse-market-meta.json', process.env.PULSE_MARKET_META_FILE)
let db: Record<string, MarketMeta> | null = null
const load = () => {
  if (db) return db
  try {
    db = readJson<Record<string, MarketMeta>>(FILE)
  } catch {
    db = {}
  }
  return db
}

/** sha256 of the canonical JSON {question, outcomes, symbols}; this is the market's meta_hash on-chain. */
export function metaHash(meta: MarketMeta): Uint8Array {
  const canonical = JSON.stringify({ outcomes: meta.outcomes, question: meta.question, symbols: meta.symbols ?? [] })
  return new Uint8Array(createHash('sha256').update(canonical).digest())
}

export const metaOf = (id: bigint): MarketMeta | null => load()[id.toString()] ?? null

export function saveMeta(id: bigint, meta: MarketMeta) {
  load()[id.toString()] = meta
  writeJson(FILE, db)
}
