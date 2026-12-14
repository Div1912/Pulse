import { atom } from 'nanostores'

import { newMnemonic } from '@/features/wallet/pulse-wallet/derive'

export type CreateStep = 'backup' | 'show' | 'verify'

/**
 * The wallet being created. It lives in memory only (never on disk) until the person finishes, and it survives the trip
 * to the browser for Google sign-in, so coming back lands on the backup step with the same 12 words.
 */
export type Draft = { check: [number, number]; mnemonic: string; step: CreateStep }

export const $draft = atom<Draft | null>(null)

/** Two different word positions (0-11) to ask for, so a person who skipped writing the phrase down is caught. */
function pickCheck(): [number, number] {
  const a = Math.floor(Math.random() * 12)
  let b = Math.floor(Math.random() * 11)
  if (b >= a) b += 1
  return a < b ? [a, b] : [b, a]
}

export function startDraft(): Draft {
  const draft: Draft = { check: pickCheck(), mnemonic: newMnemonic(), step: 'show' }
  $draft.set(draft)
  return draft
}

export const setStep = (step: CreateStep) => {
  const d = $draft.get()
  if (d) $draft.set({ ...d, step })
}

export const clearDraft = () => $draft.set(null)
