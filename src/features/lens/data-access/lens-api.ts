import { api } from '@/shared/api/client'
import type {
  LensApproveResponse,
  LensDecision,
  LensDraftView,
  LensEntryWatch,
  LensEvaluateResponse,
  LensJournalEntry,
  LensJournalResponse,
  LensParseResponse,
  LensShareDetailResponse,
  LensShareSnapshot,
  LensSide,
  LensVenue,
  PerpMode,
} from '@/shared/api/types'

export const parseLensSignal = (body: { text?: string; imageBase64?: string; mimeType?: string }) =>
  api<LensParseResponse>('/lens/parse', { body, method: 'POST', timeoutMs: 25_000 })

export const evaluateLensSetup = (
  body: { draft: LensDraftView; riskBudgetUsd: number; venue?: 'auto' | LensVenue; mode?: PerpMode },
  token?: string | null,
) => api<LensEvaluateResponse>('/lens/evaluate', { body, method: 'POST', timeoutMs: 20_000, token: token ?? undefined })

export const recordLensJournal = (
  token: string,
  body: {
    draft: LensDraftView
    decision: LensDecision
    riskBudgetUsd: number
    venue?: 'auto' | LensVenue
    mode?: PerpMode
    openPractice?: boolean
    txSignature?: string
  },
) =>
  api<{ entry: LensJournalEntry; evaluation: LensEvaluateResponse }>('/lens/journal', {
    body,
    method: 'POST',
    timeoutMs: 20_000,
    token,
  })

export const updateLensJournalState = (
  token: string,
  id: string,
  body: { decision: LensDecision; txSignature?: string; userOutcomeNote?: string },
) =>
  api<{ entry: LensJournalEntry }>(`/lens/journal/${encodeURIComponent(id)}`, {
    body,
    method: 'PATCH',
    timeoutMs: 15_000,
    token,
  })

export const fetchLensJournal = (token: string) =>
  api<LensJournalResponse>('/lens/journal', { timeoutMs: 15_000, token })

export const createLensShare = (draft: LensDraftView, token?: string | null) =>
  api<LensShareSnapshot>('/lens/share', {
    body: { draft },
    method: 'POST',
    timeoutMs: 15_000,
    token: token ?? undefined,
  })

export const fetchLensShare = (id: string, token?: string | null) =>
  api<LensShareDetailResponse>(`/lens/share/${encodeURIComponent(id)}`, {
    timeoutMs: 15_000,
    token: token ?? undefined,
  })

export const watchLensEntry = (
  token: string,
  body: { draft: LensDraftView; riskBudgetUsd: number; venue?: 'auto' | LensVenue },
) => api<{ watch: LensEntryWatch }>('/lens/watch-entry', { body, method: 'POST', timeoutMs: 15_000, token })

export const approveLensPlan = (
  body: {
    draft: LensDraftView
    reviewedPriceUsd: number
    riskBudgetUsd: number
    venue?: 'auto' | LensVenue
    mode?: PerpMode
  },
  token?: string | null,
) => api<LensApproveResponse>('/lens/approve', { body, method: 'POST', timeoutMs: 15_000, token: token ?? undefined })

export const planHeldPosition = (
  body: {
    symbolOrMint: string
    entryPriceUsd: number
    quantity: number
    side: LensSide
    riskBudgetUsd: number
    rrMultiple?: number
  },
  token?: string | null,
) =>
  api<{ evaluation: LensEvaluateResponse }>('/lens/position-plan', {
    body,
    method: 'POST',
    timeoutMs: 15_000,
    token: token ?? undefined,
  })
