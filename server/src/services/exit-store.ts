import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { ExitAlert } from '../api-types'

/** Stand-in for an `exits` table until Postgres is set up. One exit setting per user and token. */
const FILE = process.env.EXITS_FILE ?? fileURLToPath(new URL('../../data/exits.json', import.meta.url))

type Stored = ExitAlert & { user: string }
let exits: Stored[] | null = null

function load(): Stored[] {
  if (exits) return exits
  try {
    exits = JSON.parse(readFileSync(FILE, 'utf8')) as Stored[]
  } catch {
    exits = []
  }
  return exits
}

function save() {
  mkdirSync(dirname(FILE), { recursive: true })
  writeFileSync(FILE, JSON.stringify(exits, null, 2))
}

export const exitsOf = (user: string): ExitAlert[] =>
  load()
    .filter((e) => e.user === user)
    .map(({ user: _user, ...rest }) => rest)

export const activeExit = (user: string, mint: string) =>
  load().find((e) => e.user === user && e.mint === mint && e.status === 'active') ?? null

export function setExit(user: string, exit: Omit<ExitAlert, 'status' | 'createdAt'>) {
  const list = load()
  const i = list.findIndex((e) => e.user === user && e.mint === exit.mint)
  const stored: Stored = { ...exit, createdAt: new Date().toISOString(), status: 'active', user }
  if (i >= 0) list[i] = stored
  else list.push(stored)
  save()
}

export function removeExit(user: string, mint: string) {
  exits = load().filter((e) => !(e.user === user && e.mint === mint))
  save()
}

/** An exit fires once: after it, it stays on record as hit until the person sets new ones. */
export function markHit(user: string, mint: string, kind: 'tp' | 'sl') {
  const e = load().find((x) => x.user === user && x.mint === mint)
  if (e) {
    e.status = kind === 'tp' ? 'tp_hit' : 'sl_hit'
    save()
  }
}
