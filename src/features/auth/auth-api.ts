import type { SignInPayload } from '@wallet-ui/react-native-kit'

import type { User } from '@/features/auth/session-store'
import { api } from '@/shared/api/client'
import type { HandleCheck } from '@/shared/api/types'

/** The server issues the whole Sign-in-with-Solana payload (domain, nonce, expiry); the app only adds the address. */
export type IssuedSiwsPayload = Omit<SignInPayload, 'address'>

export function requestSiwsPayload() {
  return api<IssuedSiwsPayload>('/auth/siws/nonce', { method: 'POST' })
}

export function verifySiws(input: {
  address: string
  googleToken?: string
  nonce: string
  signature: number[]
  signedMessage: number[]
}) {
  return api<{ isNew: boolean; token: string; user: User }>('/auth/siws/verify', { body: input, method: 'POST' })
}

export function fetchMe(token: string, timeoutMs = 4500) {
  return api<{ user: User }>('/me', { retries: 0, timeoutMs, token })
}

export function patchMe(token: string, body: Partial<Pick<User, 'currency' | 'lossLimitUsd'>>) {
  return api<{ user: User }>('/me', { body, method: 'PATCH', token })
}

export const checkHandle = (name: string, token?: string | null) =>
  api<HandleCheck>(`/handles/check/${encodeURIComponent(name)}`, { token })

export const saveHandle = (token: string, handle: string) =>
  api<{ user: User }>('/me/handle', { body: { handle }, method: 'PUT', token })
