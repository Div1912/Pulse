import { api } from '@/shared/api/client'

export type GoogleSessionResponse = {
  address: string | null
  email: string | null
  handle: string | null
  hasAccount: boolean
  hasBackup: boolean
}

export const googleStart = () => api<{ url: string }>('/auth/google/start')

export const googleSession = (accessToken: string) =>
  api<GoogleSessionResponse>('/auth/google/session', {
    body: { accessToken },
    method: 'POST',
  })

export const fetchBackup = (accessToken: string) =>
  api<{ address: string; blob: string }>('/wallet-backup/fetch', { body: { accessToken }, method: 'POST' })

export const putBackup = (input: { accessToken: string; address: string; blob: string; replace?: boolean }) =>
  api<{ address: string; saved: boolean }>('/wallet-backup', { body: input, method: 'PUT' })

/** Ties the wallet that just signed in (by its session) to the Google account (by its token). */
export const linkGoogle = (sessionToken: string, accessToken: string) =>
  api<{ linked: boolean }>('/auth/google/link', { body: { accessToken }, method: 'PUT', token: sessionToken })
