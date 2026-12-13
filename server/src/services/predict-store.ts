import { randomUUID } from 'node:crypto'

import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { PredictDirection, PredictOutcome, PredictTf } from '../api-types'

/** Stand-in for the `predictions` table until Postgres is set up. */
const FILE = dataFile('predictions.json', process.env.PREDICT_FILE)

export interface StoredCall {
  id: string
  user: string
  mint: string
  symbol: string
  pool: string
  tf: PredictTf
  direction: PredictDirection
  candleOpen: number
  outcome: PredictOutcome
  points: number
  note: string | null
  createdAt: number
}

let calls: StoredCall[] | null = null

function load(): StoredCall[] {
  if (calls) return calls
  try {
    calls = readJson<StoredCall[]>(FILE)
  } catch {
    calls = []
  }
  return calls
}

function save() {
  writeJson(FILE, calls)
}

export function findCall(user: string, mint: string, tf: PredictTf, candleOpen: number) {
  return load().find((c) => c.user === user && c.mint === mint && c.tf === tf && c.candleOpen === candleOpen) ?? null
}

export function addCall(call: Omit<StoredCall, 'id' | 'outcome' | 'points' | 'note' | 'createdAt'>): StoredCall {
  const stored: StoredCall = {
    ...call,
    createdAt: Date.now(),
    id: randomUUID(),
    note: null,
    outcome: 'pending',
    points: 0,
  }
  load().push(stored)
  save()
  return stored
}

export const pendingCalls = () => load().filter((c) => c.outcome === 'pending')
export const callsOf = (user: string) => load().filter((c) => c.user === user)

export function settleCall(
  id: string,
  outcome: Exclude<PredictOutcome, 'pending'>,
  points: number,
  note: string | null,
) {
  const call = load().find((c) => c.id === id)
  if (!call || call.outcome !== 'pending') return null
  call.outcome = outcome
  call.points = points
  call.note = note
  save()
  return call
}

/** Every stored call, for the weekly ranking. */
export const allCalls = () => load()
