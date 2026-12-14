import { api } from '@/shared/api/client'
import type {
  ChartRange,
  ChartResponse,
  PerpAccountResponse,
  PerpMarketsResponse,
  PerpMode,
  PerpOpenQuote,
  PerpPrefsView,
  PerpShadowResponse,
  PerpSide,
  PerpSubmitResult,
  PerpTxResponse,
  PracticePerpsResponse,
} from '@/shared/api/types'

export const fetchPerpMarkets = () => api<PerpMarketsResponse>('/perps/markets', { timeoutMs: 15_000 })
export const fetchPerpAccount = (token: string, mode: PerpMode) =>
  api<PerpAccountResponse>(`/perps/account?mode=${mode}`, { timeoutMs: 15_000, token })

export const savePerpPrefs = (token: string, body: { execution?: 'market' | 'limit'; feeBudgetUsd?: number | null }) =>
  api<PerpPrefsView>('/perps/prefs', { body, method: 'PUT', token })

export const fetchPerpCandles = (symbol: string, tf: ChartRange) =>
  api<ChartResponse>(`/perps/candles?symbol=${encodeURIComponent(symbol)}&tf=${tf}`, { timeoutMs: 15_000 })

export const fetchPerpShadow = (token: string) => api<PerpShadowResponse>('/perps/shadow', { token })

const post = <T>(path: string, token: string, body: unknown = {}, timeoutMs = 20_000) =>
  api<T>(path, { body, method: 'POST', timeoutMs, token })

export const buildRegister = (token: string) => post<PerpTxResponse>('/perps/register/build', token)
export const sendRegister = (token: string, body: { requestId: string; signedTransaction: string }) =>
  post<PerpSubmitResult>('/perps/register/send', token, body, 60_000)
export const buildDeposit = (token: string, amountUsd: number) =>
  post<PerpTxResponse>('/perps/deposit/build', token, { amountUsd })
export const buildWithdraw = (token: string, amountUsd: number) =>
  post<PerpTxResponse>('/perps/withdraw/build', token, { amountUsd })
export const buildClose = (token: string, symbol: string, subaccountIndex: number) =>
  post<PerpTxResponse>('/perps/close/build', token, { subaccountIndex, symbol })
export const buildCancel = (token: string, symbol: string, subaccountIndex: number) =>
  post<PerpTxResponse>('/perps/cancel/build', token, { subaccountIndex, symbol })
export const submitPerp = (token: string, body: { requestId: string; signedTransaction: string }) =>
  post<PerpSubmitResult>('/perps/submit', token, body, 60_000)

export interface OpenRequest {
  symbol: string
  side: PerpSide
  mode: PerpMode
  marginUsd: number
  leverage: number
  takeProfit: number | null
  stopLoss: number | null
  limitPrice?: number | null
}

export const buildOpen = (token: string, body: OpenRequest) =>
  post<PerpOpenQuote>('/perps/open/build', token, body, 25_000)

export const fetchPracticePerps = (token: string) => api<PracticePerpsResponse>('/practice/perps', { token })
export const openPracticePerp = (token: string, body: OpenRequest) =>
  post<PracticePerpsResponse>('/practice/perps/open', token, body)
export const closePracticePerp = (token: string, id: string) =>
  post<PracticePerpsResponse>('/practice/perps/close', token, { id })
