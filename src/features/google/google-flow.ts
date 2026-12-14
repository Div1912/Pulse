import * as Linking from 'expo-linking'
import { atom } from 'nanostores'

import { googleStart, type GoogleSessionResponse } from '@/features/google/google-api'
import { kv } from '@/shared/storage'

/** Why Google was opened, so the return link knows where to go: sign up or in, or (while creating a wallet) back it up. */
export type GoogleIntent = 'backup' | 'signin'

const INTENT_KEY = 'pulse.google.intent'
const savedIntent = kv.getString(INTENT_KEY)

export const $googleIntent = atom<GoogleIntent>(savedIntent === 'backup' ? 'backup' : 'signin')

export function setGoogleIntent(intent: GoogleIntent) {
  $googleIntent.set(intent)
  kv.set(INTENT_KEY, intent)
}

/** Who Google says the person is: their email, whether they already have a Pulse account, and their linked wallet/username. */
export type GoogleAccount = GoogleSessionResponse
export const $googleAccount = atom<GoogleAccount | null>(null)
/** The Supabase token from the last Google sign-in. Memory only: it is never saved, and it expires within the hour. */
export const $googleToken = atom<string | null>(null)

/**
 * Captures `pulse://auth-callback#access_token=…` the instant Android delivers `onNewIntent`, even before Expo Router
 * finishes mounting `/auth-callback` (where `Linking.useURL()` would otherwise miss the already-fired event).
 */
export const $pendingGoogleCallbackUrl = atom<string | null>(null)

const isAuthCallbackUrl = (url: string) =>
  url.includes('auth-callback') || url.includes('access_token=') || url.includes('error_description=')

Linking.addEventListener('url', ({ url }) => {
  if (url && isAuthCallbackUrl(url)) $pendingGoogleCallbackUrl.set(url)
})

export function clearPendingGoogleCallback() {
  $pendingGoogleCallbackUrl.set(null)
  Linking.clearInitialURL()
}

/** Opens Google sign-in in the browser. Supabase sends the person back to pulse://auth-callback when done. */
export async function openGoogleSignIn(intent: GoogleIntent = 'signin') {
  const { url } = await googleStart()
  setGoogleIntent(intent)
  $googleToken.set(null)
  clearPendingGoogleCallback()
  await Linking.openURL(url)
}

/** Reads the return link: `pulse://auth-callback#access_token=…` (or `#error_description=…`). */
export function parseGoogleCallback(url: string): { error: string } | { token: string } | null {
  if (!isAuthCallbackUrl(url)) return null
  const fragment = url.split('#')[1]
  const query = url.split('?')[1]?.split('#')[0]
  for (const part of [fragment, query]) {
    if (!part) continue
    const params = new URLSearchParams(part)
    const token = params.get('access_token')
    if (token) return { token }
    const error = params.get('error_description') ?? params.get('error')
    if (error) return { error: error.replace(/\+/g, ' ') }
  }
  return null
}
