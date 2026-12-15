import { api } from '@/shared/api/client'
import type { HandleLookup, SendContact, SendQuote, SendResult } from '@/shared/api/types'

export const lookupHandle = (name: string) => api<HandleLookup>(`/handles/${encodeURIComponent(name)}`)
export const searchHandles = (q: string) =>
  api<{ handles: HandleLookup[] }>(`/handles/search?q=${encodeURIComponent(q)}`, { retries: 1 })
export const lookupWallet = (wallet: string) => api<HandleLookup>(`/handles/by-wallet/${wallet}`)

export const fetchContacts = (token: string) => api<{ contacts: SendContact[] }>('/send/contacts', { token })

export const buildSend = (
  token: string,
  body: { amount: string; memo?: string | null; mint: string; pay?: boolean; references?: string[]; to: string },
) => api<SendQuote>('/send/build', { body, method: 'POST', timeoutMs: 20_000, token })

export const submitSend = (token: string, body: { requestId: string; signedTransaction: string }) =>
  api<SendResult>('/send/submit', { body, method: 'POST', timeoutMs: 45_000, token })
