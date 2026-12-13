import { dataFile } from '../data-dir'
import { readJson, writeJson } from '../persist'
import type { ExitAlert } from '../api-types'

/** Stand-in for an `exits` table until Postgres is set up. One exit setting per user and token. */
const FILE = dataFile('exits.json', process.env.EXITS_FILE)

type Stored = ExitAlert & { user: string }
let exits: Stored[] | null = null

function load(): Stored[] {
  if (exits) return exits
  try {
    exits = readJson<Stored[]>(FILE)
  } catch {
    exits = []
  }
  return exits
}

function save() {
  writeJson(FILE, exits)
}

export const exitsOf = (user: string): ExitAlert[] =>
  load()
    .filter((e) => e.user === user)
    // Exits saved before the trailing stop existed have neither field.
    .map(({ user: _user, ...rest }) => ({
      ...rest,
      orderId: rest.orderId ?? null,
      peakPriceUsd: rest.peakPriceUsd ?? rest.basePriceUsd,
      trailPct: rest.trailPct ?? null,
    }))

export const activeExit = (user: string, mint: string) =>
  load().find((e) => e.user === user && e.mint === mint && e.status === 'active') ?? null

export function setExit(
  user: string,
  exit: Omit<ExitAlert, 'status' | 'createdAt' | 'peakPriceUsd' | 'orderId'> & { orderId?: string | null },
) {
  const list = load()
  const i = list.findIndex((e) => e.user === user && e.mint === exit.mint)
  const stored: Stored = {
    ...exit,
    orderId: exit.orderId ?? null,
    peakPriceUsd: exit.basePriceUsd,
    createdAt: new Date().toISOString(),
    status: 'active',
    user,
  }
  if (i >= 0) list[i] = stored
  else list.push(stored)
  save()
}

export function removeExit(user: string, mint: string) {
  exits = load().filter((e) => !(e.user === user && e.mint === mint))
  save()
}

/** An exit fires once: after it, it stays on record as hit until the person sets new ones. */
export function markHit(user: string, mint: string, kind: 'tp' | 'sl' | 'trail') {
  const e = load().find((x) => x.user === user && x.mint === mint)
  if (e) {
    e.status = kind === 'tp' ? 'tp_hit' : kind === 'sl' ? 'sl_hit' : 'trail_hit'
    save()
  }
}

/** Remember a new high for the trailing stop. */
export function setPeak(user: string, mint: string, peak: number) {
  const e = load().find((x) => x.user === user && x.mint === mint)
  if (e && peak > (e.peakPriceUsd ?? 0)) {
    e.peakPriceUsd = peak
    save()
  }
}

/** The exit for a token, active or not (to find its Jupiter order). */
export const exitFor = (user: string, mint: string) => load().find((e) => e.user === user && e.mint === mint) ?? null
