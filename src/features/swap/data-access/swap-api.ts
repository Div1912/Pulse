import { api } from '@/shared/api/client'
import type { SwapOrder, SwapResult } from '@/shared/api/types'

export const requestOrder = (body: { amountUsd: number; mint: string; payWith: 'usdc' | 'sol'; taker: string }) =>
  api<SwapOrder>('/swap/order', { body, method: 'POST', timeoutMs: 20_000 })

export const requestTokenOrder = (body: {
  amountUsd?: number
  inputMint: string
  outputMint: string
  percent?: number
  taker: string
}) => api<SwapOrder>('/swap/token-order', { body, method: 'POST', timeoutMs: 20_000 })

export const executeSwap = (body: { requestId: string; signedTransaction: string }) =>
  api<SwapResult>('/swap/execute', { body, method: 'POST', timeoutMs: 45_000 })

export const requestSellOrder = (body: { mint: string; percent: number; receiveIn: 'usdc' | 'sol'; taker: string }) =>
  api<SwapOrder>('/swap/sell-order', { body, method: 'POST', timeoutMs: 20_000 })
