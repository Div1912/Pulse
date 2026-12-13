import { api } from '@/shared/api/client'
import type { PracticeFillResult, PracticeResponse, SwapOrder } from '@/shared/api/types'

export const fetchPractice = (token: string) => api<PracticeResponse>('/practice', { token })

export const resetPractice = (token: string) =>
  api<PracticeResponse>('/practice/reset', { body: {}, method: 'POST', token })

export const practiceOrder = (
  body: { amountUsd: number; mint: string; side: 'buy' } | { mint: string; percent: number; side: 'sell' },
  token: string,
) => api<SwapOrder>('/practice/order', { body, method: 'POST', timeoutMs: 20_000, token })

export const practiceFill = (requestId: string, token: string) =>
  api<PracticeFillResult>('/practice/fill', { body: { requestId }, method: 'POST', token })
