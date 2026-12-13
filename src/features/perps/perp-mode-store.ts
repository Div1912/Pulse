import { atom } from 'nanostores'

import type { PerpMode } from '@/shared/api/types'
import { readJson, writeJson } from '@/shared/storage'

const KEY = 'pulse.perpMode'
const saved = readJson<PerpMode>(KEY)

/** Protect, Smart or Pro. Everyone starts in Protect. */
export const $perpMode = atom<PerpMode>(saved === 'smart' || saved === 'pro' ? saved : 'protect')

export function setPerpMode(mode: PerpMode) {
  $perpMode.set(mode)
  writeJson(KEY, mode)
}
