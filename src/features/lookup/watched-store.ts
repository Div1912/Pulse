import { atom } from 'nanostores'

import { readJson, writeJson } from '@/shared/storage'

const KEY = 'pulse.watched'
const MAX = 10

/** Wallets saved for watch-only viewing. Kept on the phone; read-only, nothing is signed. */
export const $watched = atom<string[]>(readJson<string[]>(KEY) ?? [])

export function watch(address: string) {
  const next = [address, ...$watched.get().filter((a) => a !== address)].slice(0, MAX)
  $watched.set(next)
  writeJson(KEY, next)
}

export function unwatch(address: string) {
  const next = $watched.get().filter((a) => a !== address)
  $watched.set(next)
  writeJson(KEY, next)
}
