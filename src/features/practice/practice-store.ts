import { atom } from 'nanostores'

import { readJson, writeJson } from '@/shared/storage'

const KEY = 'pulse.practice'

/**
 * Practice mode: buys and sells use Jupiter's real quote but fill into a practice book on the server. Nothing is
 * signed and no real money moves. Off by default.
 */
export const $practiceOn = atom<boolean>(readJson<boolean>(KEY) === true)

export function setPracticeOn(on: boolean) {
  $practiceOn.set(on)
  writeJson(KEY, on)
}
