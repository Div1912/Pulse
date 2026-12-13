import { atom } from 'nanostores'

import type { Currency } from '@/shared/format'
import { kv, readJson, secureToken, writeJson } from '@/shared/storage'

export type User = {
  currency: Currency
  id: string
  isGenesis: boolean
  /** True when this session was created on the phone only, because no Pulse server is configured (dev builds). */
  local?: boolean
  lossLimitUsd: number | null
  skrName?: string | null
  /** Pulse username without the suffix ("zack" for zack@pulse); missing on sessions saved before usernames. */
  handle?: string | null
  wallet: string
}

export type Session = { token: string; user: User }

export type Prefs = {
  alertsAsked: boolean
  currency: Currency
  guest: boolean
  lossLimitUsd: number | null
  onboardingDone: boolean
  setupDone: boolean
}

const PREFS_KEY = 'pulse.prefs'
const USER_KEY = 'pulse.user'

const defaultPrefs: Prefs = {
  alertsAsked: false,
  currency: 'USD',
  guest: false,
  lossLimitUsd: null,
  onboardingDone: false,
  setupDone: false,
}

export const $prefs = atom<Prefs>({ ...defaultPrefs, ...readJson<Partial<Prefs>>(PREFS_KEY) })
export const $session = atom<Session | null>(null)

export function updatePrefs(patch: Partial<Prefs>) {
  const next = { ...$prefs.get(), ...patch }
  $prefs.set(next)
  writeJson(PREFS_KEY, next)
}

/** Loads the saved session (token from secure storage, user from the app store). Call once at boot. */
export async function hydrateSession() {
  const token = await secureToken.get()
  const user = readJson<User>(USER_KEY)
  $session.set(token && user ? { token, user } : null)
}

export async function saveSession(session: Session) {
  await secureToken.set(session.token)
  writeJson(USER_KEY, session.user)
  $session.set(session)
}

export function patchUser(patch: Partial<User>) {
  const current = $session.get()
  if (!current) return
  const user = { ...current.user, ...patch }
  writeJson(USER_KEY, user)
  $session.set({ ...current, user })
}

/** Sign out: forget the session. Preferences (onboarding done, currency) stay. */
export async function clearSession() {
  await secureToken.clear()
  kv.remove(USER_KEY)
  $session.set(null)
}

/** How Pulse names the signed-in person: zack@pulse, else their .skr name, else the short address. */
export function displayName(user: Pick<User, 'handle' | 'skrName' | 'wallet'> | null | undefined): string {
  if (!user) return ''
  if (user.handle) return `${user.handle}@pulse`
  return user.skrName ?? `${user.wallet.slice(0, 4)}…${user.wallet.slice(-4)}`
}
